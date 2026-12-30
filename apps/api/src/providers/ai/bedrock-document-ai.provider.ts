import { BedrockRuntimeClient, ConverseCommand, type Tool, type ContentBlock } from "@aws-sdk/client-bedrock-runtime";
import { Injectable, Logger } from "@nestjs/common";
import { AppConfigService } from "../../config/app-config.service";
import type {
  DocumentAIProvider,
  DocumentExtractionRequest,
  DocumentExtractionResponse,
} from "./document-ai-provider.interface";
import { validateExtractionResult } from "./document-extraction-schema";
import { EXTRACTION_SYSTEM_PROMPT } from "./prompts/extraction-prompt";
import { retryWithBackoff } from "./retry";

const TOOL_NAME = "record_extraction";

/// Same hand-authored JSON Schema as ClaudeDocumentAiProvider's
/// EXTRACTION_TOOL_INPUT_SCHEMA (document-extraction-schema.ts mirrored
/// exactly) — Bedrock's Converse API toolConfig takes a plain JSON Schema
/// under `inputSchema.json`, identical shape to the Anthropic SDK's
/// `input_schema`, so this is the same object, not a reimplementation.
const EXTRACTION_TOOL_INPUT_SCHEMA = {
  type: "object",
  properties: {
    is_academic: { type: "boolean" },
    language: { type: "string" },
    doc_type: {
      type: "string",
      enum: [
        "exam_schedule",
        "holiday_notice",
        "event_circular",
        "fee_notice",
        "assignment",
        "ptm_notice",
        "competition",
        "timetable",
        "report_card",
        "general_announcement",
        "not_academic",
      ],
    },
    audience_scope: { type: "string", enum: ["school_wide", "class", "child_specific", "unknown"] },
    contains_child_name: { type: "boolean" },
    transcript: { type: "string" },
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          item_type: { type: "string", enum: ["event", "deadline", "requirement", "parent_action", "holiday"] },
          category: {
            type: ["string", "null"],
            enum: [
              "EXAM",
              "OLYMPIAD",
              "COMPETITIVE_EXAM",
              "ASSIGNMENT",
              "HOMEWORK",
              "PROJECT",
              "COMPETITION",
              "PTM",
              "SCHOOL_EVENT",
              "SPORTS",
              "FIELD_TRIP",
              "DEADLINE",
              "HOLIDAY",
              "STUDY_ACTIVITY",
              "OTHER_ACADEMIC",
              null,
            ],
          },
          title: { type: "string" },
          title_en: { type: ["string", "null"] },
          audience: {
            type: "object",
            properties: {
              school_section_label: { type: ["string", "null"] },
              grades: { type: "array", items: { type: "string" } },
              sections: { type: "array", items: { type: "string" } },
            },
            required: ["school_section_label", "grades", "sections"],
          },
          date_start: { type: ["string", "null"], description: "ISO 8601 date, e.g. 2026-09-03" },
          date_end: { type: ["string", "null"] },
          time: { type: ["string", "null"] },
          requirements: { type: "array", items: { type: "string" } },
          parent_action: { type: ["string", "null"] },
          details: { type: ["string", "null"] },
          source_quote: { type: "string" },
          confidence: { type: "number", minimum: 0, maximum: 1 },
        },
        required: ["item_type", "category", "title", "title_en", "audience", "date_start", "date_end", "time", "requirements", "parent_action", "details", "source_quote", "confidence"],
      },
    },
    doc_confidence: { type: "number", minimum: 0, maximum: 1 },
    possibly_cut_off: { type: "boolean" },
    needs_escalation_reason: { type: ["string", "null"] },
  },
  required: [
    "is_academic",
    "language",
    "doc_type",
    "audience_scope",
    "contains_child_name",
    "transcript",
    "items",
    "doc_confidence",
    "possibly_cut_off",
    "needs_escalation_reason",
  ],
} as const;

function imageFormatFromMimeType(mimeType: string): "jpeg" | "png" | "webp" | "gif" {
  if (mimeType === "image/png") return "png";
  if (mimeType === "image/webp") return "webp";
  if (mimeType === "image/gif") return "gif";
  return "jpeg";
}

function isRetryableBedrockError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const name = "name" in error ? String((error as { name?: unknown }).name) : "";
  // Bedrock's own transient-failure exception names (distinct from Converse's
  // generic HTTP layer) — ThrottlingException/ModelTimeoutException/
  // ServiceUnavailableException/InternalServerException are all documented
  // as retry-safe by AWS; ValidationException/AccessDeniedException are not.
  return ["ThrottlingException", "ModelTimeoutException", "ServiceUnavailableException", "InternalServerException"].includes(name);
}

/// D2 fallback: AWS Bedrock India geographic cross-Region inference,
/// selected purely by DOCUMENT_AI_PROVIDER=bedrock config — same
/// DocumentAIProvider interface as ClaudeDocumentAiProvider, same §11 tool
/// schema, same escalation contract (request.escalate switches
/// BEDROCK_MODEL_ID -> BEDROCK_ESCALATION_MODEL_ID). Built against the
/// Converse API's `toolConfig` (tool use), not Bedrock's separate
/// "Structured Outputs" feature — AWS's own Claude Haiku 4.5 model card
/// documents that Structured Outputs specifically isn't supported through
/// the India geographic inference profile, but says nothing excluding tool
/// use through the same profile (verified via AWS's Dec 2026 announcement
/// and model-card docs; the brief: "Verify current Bedrock India model
/// availability before wiring it" — this is that verification, not a
/// guess). **Untested against a live Bedrock endpoint** — no AWS credentials
/// exist in this build pass, same "code-complete but unverified without the
/// real vendor" caveat as AUTH_MODE=auth0 elsewhere in this repo; brief D2
/// itself calls for testing this before beta ends.
@Injectable()
export class BedrockDocumentAiProvider implements DocumentAIProvider {
  private readonly logger = new Logger(BedrockDocumentAiProvider.name);
  private client: BedrockRuntimeClient | null = null;

  constructor(private readonly config: AppConfigService) {}

  private getClient(): BedrockRuntimeClient {
    const accessKeyId = this.config.get("AWS_BEDROCK_ACCESS_KEY_ID");
    const secretAccessKey = this.config.get("AWS_BEDROCK_SECRET_ACCESS_KEY");
    if (!accessKeyId || !secretAccessKey) {
      throw new Error("BedrockDocumentAiProvider selected but AWS_BEDROCK_ACCESS_KEY_ID/AWS_BEDROCK_SECRET_ACCESS_KEY are not set. See .env.example.");
    }
    if (this.client === null) {
      this.client = new BedrockRuntimeClient({
        region: this.config.get("AWS_BEDROCK_REGION"),
        credentials: { accessKeyId, secretAccessKey },
      });
    }
    return this.client;
  }

  async extract(request: DocumentExtractionRequest): Promise<DocumentExtractionResponse> {
    const client = this.getClient();
    const modelId = request.escalate ? this.config.get("BEDROCK_ESCALATION_MODEL_ID") : this.config.get("BEDROCK_MODEL_ID");

    const content: ContentBlock[] = [];
    for (const image of request.images ?? []) {
      content.push(
        image.mimeType === "application/pdf"
          ? { document: { format: "pdf", name: "upload", source: { bytes: new Uint8Array(image.data) } } }
          : { image: { format: imageFormatFromMimeType(image.mimeType), source: { bytes: new Uint8Array(image.data) } } },
      );
    }
    if (request.context.knownChildren.length > 0) {
      content.push({ text: `Known children on this account: ${request.context.knownChildren.join(", ")}` });
    }
    if (request.text !== undefined) {
      content.push({ text: request.text });
    }

    // `inputSchema.json` is typed as smithy's recursive DocumentType, which
    // this package doesn't re-export at the top level — cast the whole tool
    // definition rather than chase that internal type down.
    const tools = [
      {
        toolSpec: {
          name: TOOL_NAME,
          description: "Record the document's classification and the items extracted from it.",
          inputSchema: { json: EXTRACTION_TOOL_INPUT_SCHEMA },
        },
      },
    ] as unknown as Tool[];

    const startedAt = Date.now();
    const response = await retryWithBackoff(
      () =>
        client.send(
          new ConverseCommand({
            modelId,
            system: [{ text: EXTRACTION_SYSTEM_PROMPT }],
            messages: [{ role: "user", content }],
            toolConfig: { tools, toolChoice: { tool: { name: TOOL_NAME } } },
          }),
        ),
      { isRetryableError: isRetryableBedrockError },
    );
    const latencyMs = Date.now() - startedAt;

    if (response.stopReason === "max_tokens") {
      throw new Error(`Bedrock did not finish reading the document (stopReason=${response.stopReason}).`);
    }

    const toolUseBlock = response.output?.message?.content?.find((block) => "toolUse" in block);
    const raw = toolUseBlock && "toolUse" in toolUseBlock ? toolUseBlock.toolUse?.input : undefined;
    const safeRaw = raw ?? {
      is_academic: false,
      language: request.context.language ?? "en",
      doc_type: "not_academic",
      audience_scope: "unknown",
      contains_child_name: false,
      transcript: "",
      items: [],
      doc_confidence: 0,
      possibly_cut_off: false,
      needs_escalation_reason: "no toolUse block in response",
    };

    const validated = validateExtractionResult(safeRaw, (error, item) => {
      this.logger.warn(`Dropping one extracted item that failed validation: ${error.message} — ${JSON.stringify(item)}`);
    });

    return {
      ...validated,
      model: modelId,
      promptVersion: request.promptVersion,
      inputTokens: response.usage?.inputTokens ?? 0,
      outputTokens: response.usage?.outputTokens ?? 0,
      // Bedrock's Converse API reports prompt-cache reads under
      // usage.cacheReadInputTokens once a model/region supports caching —
      // defensively defaulted to 0 since India-profile cache support isn't
      // confirmed (same "verify before beta" caveat as the rest of this file).
      cachedTokens: (response.usage as { cacheReadInputTokens?: number } | undefined)?.cacheReadInputTokens ?? 0,
      latencyMs,
    };
  }
}
