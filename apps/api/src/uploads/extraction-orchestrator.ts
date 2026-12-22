import type { DocumentAIProvider, DocumentExtractionRequest, DocumentExtractionResponse } from "../providers/ai/document-ai-provider.interface";

export interface ExtractionWithEscalation {
  final: DocumentExtractionResponse;
  runs: DocumentExtractionResponse[];
}

/// Brief §6 escalation rule: "Validation failure, confidence below 0.90,
/// handwriting detected, dense multi-page tables" -> Sonnet 5.5, once.
/// `validateExtractionResult` (document-extraction-schema.ts) already drops
/// invalid items defensively inside the provider rather than surfacing a
/// distinct "validation failed" signal here, so this treats the model's own
/// `needs_escalation_reason` (the extraction prompt explicitly asks it to
/// set this for handwriting/dense-table/low-confidence cases) together with
/// the numeric confidence floor as the escalation trigger — a faithful,
/// non-invented reading of §6 given what the §11 schema actually reports.
export async function extractWithEscalation(
  provider: DocumentAIProvider,
  request: DocumentExtractionRequest,
  escalationMin: number,
): Promise<ExtractionWithEscalation> {
  const first = await provider.extract(request);
  const needsEscalation =
    first.needs_escalation_reason !== null ||
    first.doc_confidence < escalationMin ||
    first.items.some((item) => item.confidence < escalationMin);

  if (!needsEscalation) {
    return { final: first, runs: [first] };
  }

  const second = await provider.extract({ ...request, escalate: true });
  return { final: second, runs: [first, second] };
}
