from __future__ import annotations

from ...config import WorkerConfig
from .base import OCRProvider
from .fixture_ocr_provider import FixtureOCRProvider
from .paddle_ocr_provider import PaddleOCRProvider


def get_ocr_provider(config: WorkerConfig) -> OCRProvider:
    if config.ocr_provider == "fixture":
        return FixtureOCRProvider()
    return PaddleOCRProvider(lang=config.paddleocr_lang)
