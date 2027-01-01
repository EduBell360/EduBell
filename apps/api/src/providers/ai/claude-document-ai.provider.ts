import Anthropic from "@anthropic-ai/sdk";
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

/// Room for a large datesheet (one item per date and grade) without truncation —
/// same headroom as the Python worker's ClaudeProvider.
const MAX_TOKENS = 16000;

const TOOL_NAME = "record_extraction";

const TOOL_INSTRUCTION = `Always answer with exactly one ${TOOL_NAME} tool call, including when the document is not academic or has no items. Do not answer in text.`;

/// Hand-authored JSON Schema mirroring document-extraction-schema.ts's Zod
/// schema exactly, same convention as the Python worker's schema.py (a
/// parallel hand-authored dict, not derived via a codegen dependency).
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

function isRetryableAnthropicError(error: unknown): boolean {
  return error instanceof Anthropic.APIConnectionError;
}

/// Anthropic-compatible local servers (Ollama, via ANTHROPIC_BASE_URL) ignore a
/// forced tool_choice and answer with the tool input as JSON text instead.
function parseToolInputFromText(content: Anthropic.Messages.ContentBlock[]): unknown {
  const text = content.find((block): block is Anthropic.Messages.TextBlock => block.type === "text")?.text;
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    return undefined;
  }
}

/// Real DocumentAIProvider implementation (brief §10). The only class in
/// apps/api allowed to import the Anthropic SDK directly — this is now the
/// document-pipeline's call site (Phase 0 decision: Node/TypeScript, not
/// apps/document-worker's Python ClaudeProvider, which this supersedes once
/// Phase 1 rewires real uploads to call it).
@Injectable()
export class ClaudeDocumentAiProvider implements DocumentAIProvider {
  private readonly logger = new Logger(ClaudeDocumentAiProvider.name);
  private client: Anthropic | null = null;

  constructor(private readonly config: AppConfigService) {}

  private getClient(): Anthropic {
    if (!this.config.get("CLAUDE_API_KEY")) {
      throw new Error("ClaudeDocumentAiProvider selected but CLAUDE_API_KEY is not set. See .env.example.");
    }
    if (this.client === null) {
      this.client = new Anthropic({ apiKey: this.config.get("CLAUDE_API_KEY") });
    }
    return this.client;
  }

  async extract(request: DocumentExtractionRequest): Promise<DocumentExtractionResponse> {
    const client = this.getClient();
    const model = request.escalate ? this.config.get("CLAUDE_ESCALATION_MODEL") : this.config.get("CLAUDE_MODEL");

    const content: Anthropic.Messages.ContentBlockParam[] = [];
    for (const image of request.images ?? []) {
      content.push(
        image.mimeType === "application/pdf"
          ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: image.data.toString("base64") } }
          : {
              type: "image",
              source: { type: "base64", media_type: image.mimeType as "image/jpeg" | "image/png" | "image/webp", data: image.data.toString("base64") },
            },
      );
    }
    if (request.context.knownChildren.length > 0) {
      content.push({ type: "text", text: `Known children on this account: ${request.context.knownChildren.join(", ")}` });
    }
    if (request.text !== undefined) {
      content.push({ type: "text", text: request.text });
    }

    const startedAt = Date.now();
    const response = await retryWithBackoff(
      () =>
        client.messages.create({
          model,
          max_tokens: MAX_TOKENS,
          system: [{ type: "text", text: `${EXTRACTION_SYSTEM_PROMPT}\n\n${TOOL_INSTRUCTION}`, cache_control: { type: "ephemeral" } }],
          tools: [
            {
              name: TOOL_NAME,
              description: "Record the document's classification and the items extracted from it.",
              input_schema: EXTRACTION_TOOL_INPUT_SCHEMA as unknown as Anthropic.Messages.Tool.InputSchema,
              cache_control: { type: "ephemeral" },
            },
          ],
          // Current Sonnet and Opus models reject a forced tool with a 400, so
          // TOOL_INSTRUCTION asks for the call instead.
          tool_choice: { type: "auto" },
          messages: [{ role: "user", content }],
        }),
      { isRetryableError: isRetryableAnthropicError },
    );
    const latencyMs = Date.now() - startedAt;

    if (response.stop_reason === "max_tokens" || response.stop_reason === "refusal") {
      throw new Error(`Claude did not finish reading the document (stop_reason=${response.stop_reason}).`);
    }

    const toolUse = response.content.find((block): block is Anthropic.Messages.ToolUseBlock => block.type === "tool_use");
    const raw = toolUse?.input ?? parseToolInputFromText(response.content) ?? {
      is_academic: false,
      language: request.context.language ?? "en",
      doc_type: "not_academic",
      audience_scope: "unknown",
      contains_child_name: false,
      transcript: "",
      items: [],
      doc_confidence: 0,
      possibly_cut_off: false,
      needs_escalation_reason: "no tool_use block in response",
    };

    const validated = validateExtractionResult(raw, (error, item) => {
      this.logger.warn(`Dropping one extracted item that failed validation: ${error.message} — ${JSON.stringify(item)}`);
    });

    return {
      ...validated,
      model,
      promptVersion: request.promptVersion,
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
      cachedTokens: response.usage.cache_read_input_tokens ?? 0,
      latencyMs,
    };
  }
}
