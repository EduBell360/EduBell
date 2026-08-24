import { PDFDocument } from "pdf-lib";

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
