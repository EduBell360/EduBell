import type { DocumentExtractionResult } from "./document-extraction-schema";

export interface DocumentImageInput {
  data: Buffer;
  mimeType: string;
}

export interface DocumentExtractionRequest {
  promptVersion: string;
  /// Text-path input (digital PDF text/tables, or pasted text) — mutually
  /// exclusive with `images` in practice, but both are accepted so a
  /// caller can send OCR-free text plus page images together if needed.
  text?: string;
  images?: DocumentImageInput[];
  context: {
    knownChildren: string[];
    language?: string;
  };
  /// Brief §6: the one-time Sonnet 5.5 re-read, never a second Haiku call.
  /// Implementations pick their configured escalation model (e.g.
  /// CLAUDE_ESCALATION_MODEL) instead of the default when this is true.
  escalate?: boolean;
}

/// Per-call run metadata — deliberately shaped to match what Phase 1's
/// `extraction_runs` table (brief §12) will persist, so it can be written
/// straight through without a reshape once that table exists.
export interface DocumentExtractionRunMetadata {
  model: string;
  promptVersion: string;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  latencyMs: number;
}

export type DocumentExtractionResponse = DocumentExtractionResult & DocumentExtractionRunMetadata;

/// Node-side document-pipeline AI provider (brief §10: "Provider interface
/// (DocumentAIProvider or similar)"). Distinct from ./ai-provider.interface.ts's
/// narrower AIProvider, which is scoped to ambiguous manual event
/// categorization — this one owns the brief's new extraction/classification
/// call, reading images/PDFs/text directly (no OCR step, D3/D12).
///
/// Implementations: ClaudeDocumentAiProvider (default, Anthropic API) today;
/// an AWS Bedrock India (ap-south-1/ap-south-2) implementation is a brief §10/D2
/// follow-up (Phase 3), selected by the same DOCUMENT_AI_PROVIDER config switch,
/// no code changes at call sites.
export interface DocumentAIProvider {
  extract(request: DocumentExtractionRequest): Promise<DocumentExtractionResponse>;
}

export const DOCUMENT_AI_PROVIDER = Symbol("DOCUMENT_AI_PROVIDER");
