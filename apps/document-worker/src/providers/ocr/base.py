"""OCRProvider contract (spec §7, §25). Kept behind this interface so OCR
implementation details never scatter through the rest of the pipeline —
only paddle_ocr_provider.py (or a future replacement) knows about PaddleOCR.
"""

from __future__ import annotations

from typing import Protocol, TypedDict


class OCRPageResult(TypedDict):
    page_number: int
    text: str
    confidence: float


class OCRResult(TypedDict):
    pages: list[OCRPageResult]
    overall_confidence: float
    language_detected: str | None


class OCRProvider(Protocol):
    def extract_text(self, file_path: str, mime_type: str) -> OCRResult: ...
