"""PaddleOCRProvider's image branch (real PaddleOCR inference) is
credential/dependency-gated like the other real vendor providers in this
worker and isn't exercised with the real engine here (see
test_paddle_ocr_provider_pdf.py's own docstring for the established
precedent). Instead, a fake engine is injected directly via the provider's
own `_engine` attribute -- `_get_engine()`'s `if self._engine is None` guard
means this skips the real `import paddleocr` entirely, so these tests need
no PaddleOCR/PaddleX install at all.

Added while building PII redaction: the box each detected line comes with
(previously discarded, see paddle_ocr_provider.py's earlier fix) is exactly
what image-level redaction needs, so preserving it correctly is worth its
own direct test rather than only indirect coverage via pipeline/extract.py's
stubs.
"""

from __future__ import annotations

from unittest.mock import MagicMock

from src.providers.ocr.paddle_ocr_provider import PaddleOCRProvider


def _fake_engine_result(lines: list[tuple[list, str, float]]):
    """Mirrors PaddleOCR's real per-line result shape: (box, (text, confidence))."""
    return [[(box, (text, confidence)) for box, text, confidence in lines]]


def test_extract_from_image_preserves_each_lines_box():
    provider = PaddleOCRProvider()
    fake_engine = MagicMock()
    fake_engine.ocr.return_value = _fake_engine_result(
        [
            ([[0, 0], [10, 0], [10, 5], [0, 5]], "Name: Viaan", 0.95),
            ([[0, 6], [10, 6], [10, 10], [0, 10]], "Exam on Friday", 0.9),
        ]
    )
    provider._engine = fake_engine  # bypass _get_engine()'s real paddleocr import

    result = provider._extract_from_image("unused-path.jpg")

    page = result["pages"][0]
    assert page["text"] == "Name: Viaan\nExam on Friday"
    assert len(page["lines"]) == 2
    assert page["lines"][0] == {"text": "Name: Viaan", "confidence": 0.95, "box": [[0, 0], [10, 0], [10, 5], [0, 5]]}
    assert page["lines"][1] == {"text": "Exam on Friday", "confidence": 0.9, "box": [[0, 6], [10, 6], [10, 10], [0, 10]]}
    assert result["overall_confidence"] == (0.95 + 0.9) / 2


def test_extract_from_image_bytes_writes_a_temp_file_and_returns_the_same_shape():
    provider = PaddleOCRProvider()
    fake_engine = MagicMock()
    fake_engine.ocr.return_value = _fake_engine_result([([[0, 0], [1, 0], [1, 1], [0, 1]], "Roll No: GJ0207-01-F-113", 0.88)])
    provider._engine = fake_engine

    result = provider.extract_text_from_image_bytes(b"fake-png-bytes")

    assert fake_engine.ocr.call_count == 1
    called_path = fake_engine.ocr.call_args[0][0]
    assert called_path.endswith(".png")
    page = result["pages"][0]
    assert page["lines"][0]["text"] == "Roll No: GJ0207-01-F-113"
    assert page["lines"][0]["box"] == [[0, 0], [1, 0], [1, 1], [0, 1]]


def test_extract_from_image_with_no_detected_lines_returns_empty_result():
    provider = PaddleOCRProvider()
    fake_engine = MagicMock()
    fake_engine.ocr.return_value = [None]
    provider._engine = fake_engine

    result = provider._extract_from_image("unused-path.jpg")

    assert result["pages"][0]["text"] == ""
    assert result["pages"][0]["lines"] == []
    assert result["overall_confidence"] == 0.0
