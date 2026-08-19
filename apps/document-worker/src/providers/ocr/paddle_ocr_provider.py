"""Real OCRProvider backed by PaddleOCR (spec §25 evaluated default — open
source, self-hosted, strong Indian-language + CPU support).

PDFs are handled separately from images: this worker has no PDF-rasterization
dependency (no pdf2image/poppler), so a PDF's *embedded* text layer is read
directly via pypdf instead of running image OCR on it. A text-layer PDF
(the common case for a circular exported from Word/Google Docs) yields real
text at confidence 1.0. A page with no embedded text — a scanned image with
no text layer — yields empty text at confidence 0.0, which correctly routes
the whole document to the vision-fallback branch (spec §25): Claude's
vision-capable API reads PDF pages natively, without this worker needing to
rasterize them itself.
"""

from __future__ import annotations

from .base import OCRPageResult, OCRProvider, OCRResult

PDF_MIME_TYPE = "application/pdf"


class PaddleOCRProvider(OCRProvider):
    def __init__(self, lang: str = "en") -> None:
        self._lang = lang
        self._engine = None  # lazily constructed — importing paddleocr is slow and pulls a model download

    def _get_engine(self):
        if self._engine is None:
            from paddleocr import PaddleOCR  # deferred: optional/heavy dependency, only needed on this path

            self._engine = PaddleOCR(use_angle_cls=True, lang=self._lang, show_log=False)
        return self._engine

    def extract_text(self, file_path: str, mime_type: str) -> OCRResult:
        if mime_type == PDF_MIME_TYPE:
            return self._extract_from_pdf(file_path)
        return self._extract_from_image(file_path)

    def _extract_from_pdf(self, file_path: str) -> OCRResult:
        from pypdf import PdfReader  # deferred: not needed on the image path

        reader = PdfReader(file_path)
        pages: list[OCRPageResult] = []
        for index, page in enumerate(reader.pages):
            text = (page.extract_text() or "").strip()
            confidence = 1.0 if text else 0.0
            pages.append({"page_number": index + 1, "text": text, "confidence": confidence})

        overall = sum(p["confidence"] for p in pages) / len(pages) if pages else 0.0
        return {"pages": pages, "overall_confidence": overall, "language_detected": None}

    def _extract_from_image(self, file_path: str) -> OCRResult:
        engine = self._get_engine()
        result = engine.ocr(file_path, cls=True)
        lines: list[str] = []
        confidences: list[float] = []
        for line in (result[0] if result and result[0] else []):
            _, (text, confidence) = line
            lines.append(text)
            confidences.append(confidence)

        overall = sum(confidences) / len(confidences) if confidences else 0.0
        page: OCRPageResult = {"page_number": 1, "text": "\n".join(lines), "confidence": overall}
        return {"pages": [page], "overall_confidence": overall, "language_detected": self._lang}
