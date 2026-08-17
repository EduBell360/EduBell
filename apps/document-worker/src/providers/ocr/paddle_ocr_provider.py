"""Real OCRProvider backed by PaddleOCR (spec §25 evaluated default — open
source, self-hosted, strong Indian-language + CPU support). Implemented
fully in Part 19; this Part-1 stub proves the import boundary/interface
shape without requiring the paddleocr package to be installed for local
dev (which uses FixtureOCRProvider by default via OCR_PROVIDER=fixture).
"""

from __future__ import annotations

from .base import OCRProvider, OCRResult


class PaddleOCRProvider(OCRProvider):
    def __init__(self, lang: str = "en") -> None:
        self._lang = lang
        self._engine = None  # lazily constructed in Part 19 to avoid import cost when unused

    def extract_text(self, file_path: str, mime_type: str) -> OCRResult:
        raise NotImplementedError("PaddleOCRProvider.extract_text lands in Part 19.")
