"""OCRProvider contract (spec §7, §25). Kept behind this interface so OCR
implementation details never scatter through the rest of the pipeline —
only paddle_ocr_provider.py (or a future replacement) knows about PaddleOCR.
"""

from __future__ import annotations

from typing import NotRequired, Protocol, TypedDict


class OCRLineResult(TypedDict):
    text: str
    confidence: float
    box: list[list[float]] | None  # 4-point polygon [[x1,y1],...,[x4,y4]], or None when unavailable


class OCRPageResult(TypedDict):
    page_number: int
    text: str
    confidence: float
    lines: NotRequired[list[OCRLineResult]]  # per-line text+box, only populated by the image-OCR path


class OCRResult(TypedDict):
    pages: list[OCRPageResult]
    overall_confidence: float
    language_detected: str | None


class OCRProvider(Protocol):
    def extract_text(self, file_path: str, mime_type: str) -> OCRResult: ...

    def extract_text_from_image_bytes(self, image_bytes: bytes) -> OCRResult:
        """OCR a single already-decoded raster image (e.g. a rasterized PDF
        page) with per-line boxes populated. Used by the PII-redaction path
        for a PDF with no embedded text layer (pipeline/pdf_rasterize.py) —
        kept on the OCRProvider interface, not a PaddleOCR-specific method,
        so callers stay provider-agnostic."""
        ...
