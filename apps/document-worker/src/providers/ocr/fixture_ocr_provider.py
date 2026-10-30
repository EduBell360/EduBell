"""Test/offline OCRProvider — returns a fixed OCRResult instead of running
PaddleOCR. Used by AI/OCR contract tests (Part 24, spec §58) so CI never
needs the ~100MB PaddleOCR model or GPU/CPU-heavy inference.
"""

from __future__ import annotations

from .base import OCRPageResult, OCRProvider, OCRResult


class FixtureOCRProvider(OCRProvider):
    def __init__(self, fixture_text: str = "", confidence: float = 0.95) -> None:
        self._fixture_text = fixture_text
        self._confidence = confidence

    def extract_text(self, file_path: str, mime_type: str) -> OCRResult:
        page: OCRPageResult = {
            "page_number": 1,
            "text": self._fixture_text,
            "confidence": self._confidence,
        }
        return {
            "pages": [page],
            "overall_confidence": self._confidence,
            "language_detected": "en",
        }

    def extract_text_from_image_bytes(self, image_bytes: bytes) -> OCRResult:
        page: OCRPageResult = {
            "page_number": 1,
            "text": self._fixture_text,
            "confidence": self._confidence,
            "lines": [{"text": self._fixture_text, "confidence": self._confidence, "box": None}] if self._fixture_text else [],
        }
        return {
            "pages": [page],
            "overall_confidence": self._confidence,
            "language_detected": "en",
        }
