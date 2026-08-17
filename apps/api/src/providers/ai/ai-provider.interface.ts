export interface AIClassificationRequest {
  promptVersion: string;
  input: Record<string, unknown>;
}

export interface AIClassificationResult<T = unknown> {
  data: T;
  model: string;
  promptVersion: string;
  schemaVersion: string;
  rawTokensUsed?: number;
}

/// Node-side AIProvider — narrow use case only: assisting with AMBIGUOUS manual
/// event categorization (spec §4) and other small, well-defined decisions that
/// belong in the API rather than the document pipeline. The heavy OCR→AI
/// document pipeline lives in the Python worker (Decision D4) with its own
/// mirrored AIProvider contract — see apps/document-worker/src/providers/ai/base.py.
/// AI never determines final DB state on its own (spec §27) — every caller of
/// this interface still runs deterministic validation on the result.
export interface AIProvider {
  classify<T>(request: AIClassificationRequest): Promise<AIClassificationResult<T>>;
}

export const AI_PROVIDER = Symbol("AI_PROVIDER");
