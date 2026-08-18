"""Part 19/20: proves the HIGH/LOW OCR-confidence branch (spec §25) actually
changes what gets sent to the AI provider — HIGH never sends document bytes
(cheaper, no vision tokens), LOW always does (vision fallback).
"""

from __future__ import annotations

from src.pipeline.extract import extract_candidate_events
from src.providers.ocr.fixture_ocr_provider import FixtureOCRProvider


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


def test_high_ocr_confidence_uses_text_only_no_vision_fallback(tmp_path):
    ocr_provider = FixtureOCRProvider(fixture_text="Exam on Friday", confidence=0.95)
    ai_provider = _RecordingAIProvider()
    file_path = tmp_path / "doc.jpg"
    file_path.write_bytes(b"fake image bytes")

    extract_candidate_events(str(file_path), "image/jpeg", ocr_provider, ai_provider, ocr_confidence_threshold=0.6, context={})

    assert len(ai_provider.calls) == 1
    assert ai_provider.calls[0]["document_bytes"] is None
    assert ai_provider.calls[0]["mime_type"] is None
    assert "Exam on Friday" in ai_provider.calls[0]["ocr_text"]


def test_low_ocr_confidence_falls_back_to_vision(tmp_path):
    ocr_provider = FixtureOCRProvider(fixture_text="", confidence=0.1)
    ai_provider = _RecordingAIProvider()
    file_path = tmp_path / "doc.jpg"
    file_path.write_bytes(b"fake image bytes")

    extract_candidate_events(str(file_path), "image/jpeg", ocr_provider, ai_provider, ocr_confidence_threshold=0.6, context={})

    assert len(ai_provider.calls) == 1
    assert ai_provider.calls[0]["document_bytes"] == b"fake image bytes"
    assert ai_provider.calls[0]["mime_type"] == "image/jpeg"


def test_confidence_exactly_at_threshold_counts_as_high(tmp_path):
    ocr_provider = FixtureOCRProvider(fixture_text="text", confidence=0.6)
    ai_provider = _RecordingAIProvider()
    file_path = tmp_path / "doc.jpg"
    file_path.write_bytes(b"x")

    extract_candidate_events(str(file_path), "image/jpeg", ocr_provider, ai_provider, ocr_confidence_threshold=0.6, context={})

    assert ai_provider.calls[0]["document_bytes"] is None
