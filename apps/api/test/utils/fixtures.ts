import { PDFDocument } from "pdf-lib";
import type { DocumentExtractionResponse } from "../../src/providers/ai/document-ai-provider.interface";
import type { ExtractionItem } from "../../src/providers/ai/document-extraction-schema";

/// A genuinely valid, minimal one-page PDF — generated at runtime rather
/// than hardcoded bytes, so it always passes DocumentValidationService's
/// real pdf-lib parse (spec §19: uploads are untrusted input, checked on
/// actual content, not just a magic-byte prefix).
///
/// `uniqueMarker` defaults to a fresh value per call so two calls never
/// produce byte-identical PDFs — Document's content-hash dedup (spec §55)
/// is a real feature, not a test artifact, and two uploads in the same
/// e2e run that happened to hash identically would silently collapse into
/// one Document, which is exactly the kind of thing this fixture exists
/// to avoid tripping over by accident. Pass an explicit marker only for a
/// test that specifically wants to exercise that dedup behavior.
export async function buildValidPdfBuffer(uniqueMarker: string = `${Date.now()}-${Math.random()}`): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`test-fixture-${uniqueMarker}`);
  pdf.addPage([200, 200]);
  const bytes = await pdf.save();
  return Buffer.from(bytes);
}

/// A real, minimal (1x1 transparent) PNG — well-known test fixture bytes,
/// small enough to inline, but genuinely parseable by `image-size` (unlike
/// a hand-rolled byte string), matching a real "upload screenshot" flow.
const PNG_1X1_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

export function buildValidPngBuffer(): Buffer {
  return Buffer.from(PNG_1X1_BASE64, "base64");
}

/// Deliberately not a real PDF/image at all — no recognized magic bytes —
/// for the "reject malicious/mismatched file" flow (spec §61 #6). Not an
/// EICAR string: that flow's synchronous, upload-time rejection is
/// DocumentValidationService's own magic-byte/extension check, not a live
/// ClamAV scan (which only the Python worker performs, per Decision D4,
/// and isn't running during these Node-only e2e tests).
export function buildUnrecognizedFileBuffer(): Buffer {
  return Buffer.from("This is plain text pretending to be a PDF.", "utf-8");
}

/// A date N days from whenever the suite actually runs, not a hardcoded
/// calendar date — D20 ("circulars whose dates are all in the past add no
/// items") means any fixture with a literal past-relative date silently
/// stops reaching REVIEW_REQUIRED the moment real time catches up to it.
export function futureDateString(daysFromNow: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysFromNow);
  return d.toISOString().slice(0, 10);
}

/// One extraction item, every §11 field defaulted to a harmless value —
/// override just what a given test cares about. `confidence`/`doc_confidence`
/// default high enough (0.95) to stay under
/// EXTRACTION_CONFIDENCE_ESCALATION_MIN's default (0.9) threshold, so
/// UploadExtractionListener's extractWithEscalation() calls the queued
/// DOCUMENT_AI_PROVIDER fixture exactly once per upload, not twice.
export function buildExtractionItem(overrides: Partial<ExtractionItem> = {}): ExtractionItem {
  return {
    item_type: "event",
    category: null,
    title: "Test Item",
    title_en: null,
    audience: { school_section_label: null, grades: [], sections: [] },
    date_start: futureDateString(30),
    date_end: null,
    time: null,
    requirements: [],
    parent_action: null,
    details: null,
    source_quote: "Test Item on 10th November.",
    confidence: 0.95,
    ...overrides,
  };
}

/// A full canned DocumentExtractionResponse for queueAiExtraction() — a
/// realistic academic circular with sensible defaults (never escalates,
/// never flagged possibly-cut-off) that a test overrides piecemeal.
export function buildExtractionResponse(overrides: Partial<DocumentExtractionResponse> = {}): DocumentExtractionResponse {
  return {
    is_academic: true,
    language: "en",
    doc_type: "event_circular",
    audience_scope: "class",
    contains_child_name: true,
    transcript: "Test transcript.",
    items: [buildExtractionItem()],
    doc_confidence: 0.95,
    possibly_cut_off: false,
    needs_escalation_reason: null,
    model: "claude-haiku-5-5",
    promptVersion: "v1",
    inputTokens: 100,
    outputTokens: 50,
    cachedTokens: 0,
    latencyMs: 250,
    ...overrides,
  };
}
