"""AI/OCR contract tests over the shared fixture library (Part 24, spec
§58/§61) — the 14 required document scenarios, each a golden file under
/fixtures/ai-documents (shared with apps/api's business-rules contract
tests; see the README there for why this lives outside both app trees).

Two things are being contract-tested here, entirely offline:

1. Every fixture's `ai` block is itself schema-valid — `validate_candidates()`
   must round-trip it unchanged. This is the actual "AI contract": a real
   Claude integration is contractually required to produce output shaped
   exactly like this, and a golden file that failed its own schema check
   would be a broken fixture, not a passing one.
2. `extract_candidate_events()` (the OCR -> AI orchestration, Part 19/20)
   takes the fixture's OCR text/confidence and AI block through the real
   HIGH/LOW confidence branch (spec §25) via FixtureOCRProvider/
   FixtureAIProvider, and returns them unchanged.
"""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any

import pytest

from src.pipeline.extract import extract_candidate_events
from src.providers.ai.fixture_ai_provider import FixtureAIProvider
from src.providers.ai.schema import validate_candidates
from src.providers.ocr.fixture_ocr_provider import FixtureOCRProvider
from src.providers.pii.null_provider import NullPIIProvider

FIXTURES_DIR = Path(__file__).resolve().parents[3] / "fixtures" / "ai-documents"
OCR_CONFIDENCE_THRESHOLD = 0.6  # mirrors packages/config/src/env.schema.ts's default


def _load_manifest() -> list[dict[str, Any]]:
    manifest = json.loads((FIXTURES_DIR / "manifest.json").read_text(encoding="utf-8"))
    return manifest["fixtures"]


def _load_fixture(filename: str) -> dict[str, Any]:
    return json.loads((FIXTURES_DIR / filename).read_text(encoding="utf-8"))


MANIFEST = _load_manifest()


def test_manifest_lists_exactly_the_14_scenarios_spec_58_requires():
    assert len(MANIFEST) == 14
    for entry in MANIFEST:
        assert (FIXTURES_DIR / entry["file"]).is_file(), f"missing fixture file {entry['file']}"


@pytest.mark.parametrize("entry", MANIFEST, ids=[e["file"] for e in MANIFEST])
def test_fixture_ai_block_is_schema_valid(entry):
    fixture = _load_fixture(entry["file"])
    validated = validate_candidates(fixture["ai"])

    # A well-formed golden fixture must survive defensive re-validation
    # unchanged — same event count, same relevance flag (Business Rule 5:
    # never trust it anyway, but a *golden* file should never actually lose
    # anything to that defense).
    assert validated["isAcademicallyRelevant"] == fixture["ai"]["isAcademicallyRelevant"]
    assert len(validated["events"]) == len(fixture["ai"]["events"])
    for validated_event, original_event in zip(validated["events"], fixture["ai"]["events"]):
        assert validated_event["title"] == original_event["title"]
        assert validated_event["eventType"] == original_event["eventType"]


@pytest.mark.parametrize("entry", MANIFEST, ids=[e["file"] for e in MANIFEST])
def test_fixture_round_trips_through_extract_candidate_events(entry, tmp_path, caplog):
    fixture = _load_fixture(entry["file"])
    ocr_provider = FixtureOCRProvider(fixture_text=fixture["ocr"]["text"], confidence=fixture["ocr"]["confidence"])
    ai_provider = FixtureAIProvider(result=fixture["ai"])
    file_path = tmp_path / "document.pdf"
    file_path.write_bytes(b"%PDF-1.4 fake fixture bytes")

    with caplog.at_level(logging.INFO):
        result = extract_candidate_events(
            str(file_path),
            "application/pdf",
            ocr_provider,
            ai_provider,
            NullPIIProvider(),
            ocr_confidence_threshold=OCR_CONFIDENCE_THRESHOLD,
            max_pdf_pages=30,
            context={},
        )

    assert result["ocr"]["overall_confidence"] == fixture["ocr"]["confidence"]
    assert result["ai"]["isAcademicallyRelevant"] == fixture["ai"]["isAcademicallyRelevant"]
    assert len(result["ai"]["events"]) == len(fixture["ai"]["events"])

    # spec §25: below-threshold OCR confidence must take the vision-fallback
    # branch, at-or-above must take the cheaper text-only branch. Asserted
    # via the log line extract_candidate_events() emits for exactly this
    # reason, rather than duck-typing FixtureAIProvider's call args (it
    # ignores document_bytes/mime_type either way).
    if fixture["ocr"]["confidence"] < OCR_CONFIDENCE_THRESHOLD:
        assert any("LOW" in message for message in caplog.messages)
    else:
        assert any("HIGH" in message for message in caplog.messages)


def test_dropping_a_required_field_from_a_golden_event_is_rejected_not_silently_kept():
    # Contract regression guard: proves validate_candidates() would actually
    # catch a malformed AI response shaped like our fixtures, not just pass
    # everything through unconditionally.
    fixture = _load_fixture("01-school-circular.json")
    corrupted = json.loads(json.dumps(fixture["ai"]))  # deep copy
    del corrupted["events"][0]["confidence"]

    validated = validate_candidates(corrupted)

    assert validated["events"] == []
