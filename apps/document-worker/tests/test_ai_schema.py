from __future__ import annotations

from src.providers.ai.schema import validate_candidates


def test_valid_candidate_passes_through():
    raw = {
        "isAcademicallyRelevant": True,
        "events": [{"title": "Maths Exam", "eventType": "EXAM", "confidence": 0.9, "date": "2026-03-14"}],
    }
    result = validate_candidates(raw)
    assert result["isAcademicallyRelevant"] is True
    assert len(result["events"]) == 1
    assert result["events"][0]["title"] == "Maths Exam"


def test_drops_a_candidate_missing_a_required_field():
    raw = {"isAcademicallyRelevant": True, "events": [{"title": "Maths Exam", "confidence": 0.9}]}  # no eventType
    result = validate_candidates(raw)
    assert result["events"] == []


def test_drops_a_candidate_with_an_unrecognized_event_type():
    raw = {"isAcademicallyRelevant": True, "events": [{"title": "x", "eventType": "BIRTHDAY_PARTY", "confidence": 0.9}]}
    result = validate_candidates(raw)
    assert result["events"] == []


def test_drops_a_candidate_with_an_out_of_range_confidence():
    raw = {"isAcademicallyRelevant": True, "events": [{"title": "x", "eventType": "EXAM", "confidence": 1.5}]}
    result = validate_candidates(raw)
    assert result["events"] == []


def test_drops_a_candidate_with_a_blank_title():
    raw = {"isAcademicallyRelevant": True, "events": [{"title": "   ", "eventType": "EXAM", "confidence": 0.9}]}
    result = validate_candidates(raw)
    assert result["events"] == []


def test_keeps_valid_events_and_drops_invalid_ones_from_the_same_batch():
    raw = {
        "isAcademicallyRelevant": True,
        "events": [
            {"title": "Good", "eventType": "EXAM", "confidence": 0.9},
            {"title": "Bad", "eventType": "NOT_A_TYPE", "confidence": 0.9},
        ],
    }
    result = validate_candidates(raw)
    assert len(result["events"]) == 1
    assert result["events"][0]["title"] == "Good"


def test_non_dict_input_is_treated_as_irrelevant_with_no_events():
    result = validate_candidates("not a dict")
    assert result == {"isAcademicallyRelevant": False, "events": []}
