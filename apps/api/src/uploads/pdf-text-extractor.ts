export interface PdfTextLayerResult {
  hasUsableTextLayer: boolean;
  text: string;
  pageCount: number;
}

// Brief §13: "PDF with usable text layer on every page?" with no numeric
// definition of "usable" given — this repo's own engineering default: below
// this many characters per page, treat the page as scanned/image-only
// rather than real extracted text (a blank/near-blank page from pdfjs
// usually means there was nothing to extract, not a literally empty page).
const MIN_CHARS_PER_PAGE = 20;

interface PdfjsTextItem {
  str?: string;
}

/// Brief §13's Node equivalent of PyMuPDF/pdfplumber (pdfjs-dist, named
/// explicitly). Deliberately a best-effort text-layer check, not full table
/// reconstruction — brief §5 stage 4 warns that raw merged-cell text gets
/// jumbled for real tables; this repo does NOT yet rebuild table structure
/// from pdfjs's flat per-page text items, a known simplification. Any
/// failure (corrupt PDF, pdfjs environment quirk) degrades to "no usable
/// text layer" rather than throwing — the caller's fallback is to send the
/// PDF bytes directly to Claude as a document content block (brief §5 stage
/// 4's "render to images / use image directly" branch), which still works
/// correctly, just via the more expensive vision path.
export async function extractPdfTextLayer(buffer: Buffer): Promise<PdfTextLayerResult> {
  try {
    // pdfjs-dist ships ESM-only (no CJS build) — this repo compiles to
    // CommonJS, so a dynamic import is required even though every other
    // import in this file is static.
    const pdfjsLib = (await import("pdfjs-dist/legacy/build/pdf.mjs")) as unknown as {
      GlobalWorkerOptions: { workerSrc: string };
      getDocument: (params: { data: Uint8Array; isEvalSupported: boolean; useSystemFonts: boolean }) => {
        promise: Promise<{
          numPages: number;
          getPage: (n: number) => Promise<{ getTextContent: () => Promise<{ items: PdfjsTextItem[] }> }>;
          destroy: () => Promise<void>;
        }>;
      };
    };
    // No real worker thread is wired up for this one-off, per-request
    // extraction — an empty workerSrc makes pdfjs fall back to running in
    // the main thread (its documented "fake worker" path) rather than
    // failing to spawn one.
    pdfjsLib.GlobalWorkerOptions.workerSrc = "";

    const doc = await pdfjsLib.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false, useSystemFonts: true }).promise;
    const pageTexts: string[] = [];
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
      // eslint-disable-next-line no-await-in-loop -- pages must be read in order to preserve document reading order
      const page = await doc.getPage(pageNumber);
      // eslint-disable-next-line no-await-in-loop
      const content = await page.getTextContent();
      pageTexts.push(content.items.map((item) => item.str ?? "").join(" "));
    }
    await doc.destroy();

    const text = pageTexts.join("\n\n");
    const hasUsableTextLayer = doc.numPages > 0 && text.length / doc.numPages >= MIN_CHARS_PER_PAGE;
    return { hasUsableTextLayer, text, pageCount: doc.numPages };
  } catch {
    return { hasUsableTextLayer: false, text: "", pageCount: 0 };
  }
}
