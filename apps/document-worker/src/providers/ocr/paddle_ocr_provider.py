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

import tempfile

from .base import OCRLineResult, OCRPageResult, OCRProvider, OCRResult

PDF_MIME_TYPE = "application/pdf"


class OCRInitializationError(RuntimeError):
    """Raised instead of retrying a failed PaddleOCR engine construction.

    PaddleOCR's PaddleX backend latches a process-wide "already initialized"
    guard partway through `import paddleocr` itself, before construction can
    fail cleanly. A real one-off failure there (e.g. a missing system
    library) leaves `paddleocr` out of `sys.modules` — since Python only
    caches a module on a *successful* import — so the next call re-enters the
    same broken import chain and hits PaddleX's guard instead of the real
    error, permanently, for the life of the process (production incident:
    apps/document-worker's base image was missing libGL.so.1, and every
    document after the first one to hit OCR got a useless "PDX has already
    been initialized" instead of the real ImportError). Caching and
    re-raising the original failure keeps the real cause visible in every
    subsequent log line instead of just the first.
    """


class PaddleOCRProvider(OCRProvider):
    def __init__(self, lang: str = "en") -> None:
        self._lang = lang
        self._engine = None  # lazily constructed — importing paddleocr is slow and pulls a model download
        self._init_error: Exception | None = None

    def _get_engine(self):
        if self._init_error is not None:
            raise OCRInitializationError(
                "PaddleOCR failed to initialize earlier in this process and cannot be retried in-process "
                f"(original error: {self._init_error!r}); the worker process needs a restart"
            ) from self._init_error
        if self._engine is None:
            from paddleocr import (
                PaddleOCR,  # deferred: optional/heavy dependency, only needed on this path
            )

            try:
                self._engine = PaddleOCR(use_angle_cls=True, lang=self._lang)
            except Exception as exc:
                self._init_error = exc
                raise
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
        return self._build_result_from_engine_output(result)

    def extract_text_from_image_bytes(self, image_bytes: bytes) -> OCRResult:
        # PaddleOCR's .ocr() call takes a file path; write the already-decoded
        # bytes (e.g. a rasterized PDF page) to a temp file rather than
        # depending on in-memory-array support that varies across versions.
        with tempfile.NamedTemporaryFile(suffix=".png") as tmp:
            tmp.write(image_bytes)
            tmp.flush()
            engine = self._get_engine()
            result = engine.ocr(tmp.name, cls=True)
            return self._build_result_from_engine_output(result)

    def _build_result_from_engine_output(self, result) -> OCRResult:
        lines: list[OCRLineResult] = []
        for line in (result[0] if result and result[0] else []):
            box, (text, confidence) = line
            lines.append({"text": text, "confidence": confidence, "box": box})

        joined_text = "\n".join(line["text"] for line in lines)
        overall = sum(line["confidence"] for line in lines) / len(lines) if lines else 0.0
        page: OCRPageResult = {"page_number": 1, "text": joined_text, "confidence": overall, "lines": lines}
        return {"pages": [page], "overall_confidence": overall, "language_detected": self._lang}
