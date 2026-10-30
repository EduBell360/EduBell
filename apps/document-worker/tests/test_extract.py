"""Part 19/20: proves the HIGH/LOW OCR-confidence branch (spec §25) actually
changes what gets sent to the AI provider — HIGH never sends document bytes
(cheaper, no vision tokens), LOW always does (vision fallback).

Also proves the PII-redaction step (added alongside this docstring's
original concern) actually runs on every branch: HIGH's text-only path
redacts the OCR text; LOW's real-image path redacts both the text and blacks
out flagged regions in the image itself; and the no-text-layer-PDF path
(the gap this feature closes) rasterizes, OCRs, and redacts each page before
sending redacted page images instead of the raw PDF.
"""

from __future__ import annotations

import io
from unittest.mock import MagicMock, patch

from PIL import Image

from src.pipeline.extract import extract_candidate_events, extract_candidate_events_from_text
from src.providers.ocr.fixture_ocr_provider import FixtureOCRProvider
from src.providers.pii.null_provider import NullPIIProvider


class _RecordingAIProvider:
    def __init__(self) -> None:
        self.calls: list[dict] = []

    def classify_and_extract(self, prompt_version, ocr_text, context, document_bytes=None, mime_type=None):
        self.calls.append({
            "prompt_version": prompt_version,
            "ocr_text": ocr_text,
            "document_bytes": document_bytes,
            "mime_type": mime_type,
        })
        return {"isAcademicallyRelevant": True, "events": [], "model": "test", "promptVersion": prompt_version}


class _StubPIIProvider:
    """Redacts any line for which `should_redact` returns True, reporting a
    fake entity for it (so image-redaction logic actually fires) and leaving
    every other line untouched."""

    def __init__(self, should_redact) -> None:
        self._should_redact = should_redact
        self.calls: list[list[str]] = []

    def redact_lines(self, lines):
        self.calls.append(list(lines))
        results = []
        for line in lines:
            if self._should_redact(line):
                results.append({"redacted_text": "[REDACTED]", "entities": [{"category": "Test", "text": line, "offset": 0, "length": len(line)}]})
            else:
                results.append({"redacted_text": line, "entities": []})
        return results


class _LineOCRProvider:
    """Stub OCRProvider whose extract_text() returns per-line boxes, unlike
    FixtureOCRProvider (which never populates them) -- needed to exercise
    extract.py's image-redaction branch, which only fires when lines/boxes
    are present."""

    def __init__(self, lines: list[dict], confidence: float) -> None:
        self._lines = lines
        self._confidence = confidence

    def extract_text(self, file_path, mime_type):
        text = "\n".join(line["text"] for line in self._lines)
        page = {"page_number": 1, "text": text, "confidence": self._confidence, "lines": self._lines}
        return {"pages": [page], "overall_confidence": self._confidence, "language_detected": "en"}

    def extract_text_from_image_bytes(self, image_bytes):
        return self.extract_text("", "image/png")


class _NoTextLayerPdfOCRProvider:
    """Simulates a scanned PDF with no embedded text layer: extract_text()
    (the file-path-based, PDF-branch call extract.py makes first) returns
    empty text/0.0 confidence for every page -- the exact signal that should
    route into the new rasterize+OCR+redact path -- while
    extract_text_from_image_bytes() (called once per rasterized page)
    returns real OCR'd lines, simulating that OCR actually found text once
    the page was rendered as an image."""

    def __init__(self, page_count: int, lines: list[dict], confidence: float) -> None:
        self._page_count = page_count
        self._lines = lines
        self._confidence = confidence

    def extract_text(self, file_path, mime_type):
        pages = [{"page_number": i + 1, "text": "", "confidence": 0.0} for i in range(self._page_count)]
        return {"pages": pages, "overall_confidence": 0.0, "language_detected": None}

    def extract_text_from_image_bytes(self, image_bytes):
        text = "\n".join(line["text"] for line in self._lines)
        page = {"page_number": 1, "text": text, "confidence": self._confidence, "lines": self._lines}
        return {"pages": [page], "overall_confidence": self._confidence, "language_detected": "en"}


def _make_test_png(width: int = 20, height: int = 20) -> bytes:
    image = Image.new("RGB", (width, height), (255, 255, 255))
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def test_high_ocr_confidence_uses_text_only_no_vision_fallback(tmp_path):
    ocr_provider = FixtureOCRProvider(fixture_text="Exam on Friday", confidence=0.95)
    ai_provider = _RecordingAIProvider()
    file_path = tmp_path / "doc.jpg"
    file_path.write_bytes(b"fake image bytes")

    extract_candidate_events(str(file_path), "image/jpeg", ocr_provider, ai_provider, NullPIIProvider(), ocr_confidence_threshold=0.6, max_pdf_pages=30, context={})

    assert len(ai_provider.calls) == 1
    assert ai_provider.calls[0]["document_bytes"] is None
    assert ai_provider.calls[0]["mime_type"] is None
    assert "Exam on Friday" in ai_provider.calls[0]["ocr_text"]


def test_low_ocr_confidence_falls_back_to_vision(tmp_path):
    ocr_provider = FixtureOCRProvider(fixture_text="", confidence=0.1)
    ai_provider = _RecordingAIProvider()
    file_path = tmp_path / "doc.jpg"
    file_path.write_bytes(b"fake image bytes")

    extract_candidate_events(str(file_path), "image/jpeg", ocr_provider, ai_provider, NullPIIProvider(), ocr_confidence_threshold=0.6, max_pdf_pages=30, context={})

    assert len(ai_provider.calls) == 1
    assert ai_provider.calls[0]["document_bytes"] == b"fake image bytes"
    assert ai_provider.calls[0]["mime_type"] == "image/jpeg"


def test_confidence_exactly_at_threshold_counts_as_high(tmp_path):
    ocr_provider = FixtureOCRProvider(fixture_text="text", confidence=0.6)
    ai_provider = _RecordingAIProvider()
    file_path = tmp_path / "doc.jpg"
    file_path.write_bytes(b"x")

    extract_candidate_events(str(file_path), "image/jpeg", ocr_provider, ai_provider, NullPIIProvider(), ocr_confidence_threshold=0.6, max_pdf_pages=30, context={})

    assert ai_provider.calls[0]["document_bytes"] is None


def test_high_confidence_text_path_sends_redacted_text_not_raw_ocr_text(tmp_path):
    ocr_provider = FixtureOCRProvider(fixture_text="Roll No: SECRET123\nExam on Friday", confidence=0.95)
    ai_provider = _RecordingAIProvider()
    pii_provider = _StubPIIProvider(lambda line: "SECRET123" in line)
    file_path = tmp_path / "doc.jpg"
    file_path.write_bytes(b"fake image bytes")

    extract_candidate_events(str(file_path), "image/jpeg", ocr_provider, ai_provider, pii_provider, ocr_confidence_threshold=0.6, max_pdf_pages=30, context={})

    sent_text = ai_provider.calls[0]["ocr_text"]
    assert "SECRET123" not in sent_text
    assert "[REDACTED]" in sent_text
    assert "Exam on Friday" in sent_text  # untouched lines pass through unchanged


def test_extract_candidate_events_from_text_sends_redacted_text_no_document_bytes():
    ai_provider = _RecordingAIProvider()
    pii_provider = _StubPIIProvider(lambda line: "SECRET123" in line)

    result = extract_candidate_events_from_text(
        "Roll No: SECRET123\nExam on Friday",
        ai_provider,
        pii_provider,
        context={},
    )

    assert len(ai_provider.calls) == 1
    assert ai_provider.calls[0]["document_bytes"] is None
    assert ai_provider.calls[0]["mime_type"] is None
    sent_text = ai_provider.calls[0]["ocr_text"]
    assert "SECRET123" not in sent_text
    assert "[REDACTED]" in sent_text
    assert "Exam on Friday" in sent_text
    assert result["ocr"]["overall_confidence"] == 1.0
    assert result["ocr"]["pages"] == []


def test_low_confidence_real_image_redacts_text_and_blacks_out_flagged_regions(tmp_path):
    image_bytes = _make_test_png()
    file_path = tmp_path / "doc.jpg"
    file_path.write_bytes(image_bytes)

    lines = [
        {"text": "Name: Viaan SECRET", "confidence": 0.9, "box": [[0, 0], [10, 0], [10, 5], [0, 5]]},
        {"text": "Exam on Friday", "confidence": 0.9, "box": [[0, 6], [10, 6], [10, 10], [0, 10]]},
    ]
    ocr_provider = _LineOCRProvider(lines, confidence=0.1)  # confidence below threshold -> LOW branch
    ai_provider = _RecordingAIProvider()
    pii_provider = _StubPIIProvider(lambda line: "SECRET" in line)

    extract_candidate_events(str(file_path), "image/jpeg", ocr_provider, ai_provider, pii_provider, ocr_confidence_threshold=0.6, max_pdf_pages=30, context={})

    assert len(ai_provider.calls) == 1
    sent_bytes = ai_provider.calls[0]["document_bytes"]
    assert isinstance(sent_bytes, bytes)
    assert sent_bytes != image_bytes  # a redaction box was actually drawn
    sent_text = ai_provider.calls[0]["ocr_text"]
    assert "[REDACTED]" in sent_text
    assert "Viaan" not in sent_text
    assert "Exam on Friday" in sent_text


def test_pdf_with_no_text_layer_rasterizes_ocrs_and_redacts_each_page(tmp_path):
    file_path = tmp_path / "doc.pdf"
    file_path.write_bytes(b"%PDF-1.4 fake fixture bytes")

    fake_pages = [MagicMock() for _ in range(2)]
    for page in fake_pages:
        page.get_pixmap.return_value.tobytes.return_value = _make_test_png()
    fake_doc = MagicMock()
    fake_doc.__enter__.return_value = fake_pages
    fake_doc.__exit__.return_value = False
    fake_doc.__iter__.return_value = iter(fake_pages)

    lines = [{"text": "Roll No: GJ0207-01-F-113", "confidence": 0.9, "box": [[0, 0], [10, 0], [10, 5], [0, 5]]}]
    ocr_provider = _NoTextLayerPdfOCRProvider(page_count=2, lines=lines, confidence=0.9)
    ai_provider = _RecordingAIProvider()
    pii_provider = _StubPIIProvider(lambda line: "GJ0207" in line)

    with patch("pymupdf.open") as mock_pymupdf_open:
        mock_pymupdf_open.return_value = fake_doc
        extract_candidate_events(
            str(file_path), "application/pdf", ocr_provider, ai_provider, pii_provider,
            ocr_confidence_threshold=0.6, max_pdf_pages=5, context={},
        )

    assert len(ai_provider.calls) == 1
    sent = ai_provider.calls[0]["document_bytes"]
    assert isinstance(sent, list)
    assert len(sent) == 2  # both rasterized pages, each redacted independently
    sent_text = ai_provider.calls[0]["ocr_text"]
    assert "[REDACTED]" in sent_text
    assert "GJ0207-01-F-113" not in sent_text
