"""Strict JSON schema for AI-extracted candidate events (spec §57: "AI
outputs MUST conform to strict JSON schemas. Never parse arbitrary AI
prose").

Enforced two ways: (1) EXTRACTION_TOOL_SCHEMA is passed as an Anthropic
tool's input_schema so the model is constrained at generation time via
forced tool-use (tool_choice), and (2) validate_candidates() below
re-validates defensively anyway, since a schema mismatch should degrade a
single event (skip it, log a warning) rather than crash the whole
document's processing — "never trust it anyway" (Business Rule 5).
"""

from __future__ import annotations

from typing import Any

# Mirrors packages/shared-types/src/enums.ts EventType exactly. The manual
# "Add Academic Event" flow restricts to MANUAL_EVENT_CATEGORIES, but AI
# extraction may produce any of these — e.g. HOMEWORK, which
# is-academic-event-type.test.ts documents as "extraction-only, not
# something a parent picks by hand".
EVENT_TYPES = [
    "EXAM",
    "OLYMPIAD",
    "COMPETITIVE_EXAM",
    "ASSIGNMENT",
    "HOMEWORK",
    "PROJECT",
    "COMPETITION",
    "PTM",
    "SCHOOL_EVENT",
    "SPORTS",
    "FIELD_TRIP",
    "DEADLINE",
    "HOLIDAY",
    "STUDY_ACTIVITY",
    "OTHER_ACADEMIC",
]

EXTRACTION_TOOL_SCHEMA: dict[str, Any] = {
    "name": "record_candidate_events",
    "description": "Record whether the document is academically relevant and any candidate events found in it.",
    "input_schema": {
        "type": "object",
        "properties": {
            "isAcademicallyRelevant": {"type": "boolean"},
            "events": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "title": {"type": "string"},
                        "eventType": {"type": "string", "enum": EVENT_TYPES},
                        "date": {"type": ["string", "null"], "description": "ISO 8601 date, e.g. 2026-03-14"},
                        "startTime": {"type": ["string", "null"], "description": "24h HH:mm"},
                        "endTime": {"type": ["string", "null"], "description": "24h HH:mm"},
                        "deadline": {"type": ["string", "null"], "description": "ISO 8601 date or datetime"},
                        "location": {"type": ["string", "null"]},
                        "childClues": {"type": ["string", "null"]},
                        "description": {"type": ["string", "null"]},
                        "sourcePage": {"type": ["integer", "null"]},
                        "confidence": {"type": "number", "minimum": 0, "maximum": 1},
                    },
                    "required": ["title", "eventType", "confidence"],
                },
            },
        },
        "required": ["isAcademicallyRelevant", "events"],
    },
}

_REQUIRED_EVENT_FIELDS = ("title", "eventType", "confidence")


def validate_candidates(raw: Any) -> dict[str, Any]:
    if not isinstance(raw, dict):
        return {"isAcademicallyRelevant": False, "events": []}

    events: list[dict[str, Any]] = []
    for candidate in raw.get("events", []) or []:
        if not isinstance(candidate, dict):
            continue
        if any(field not in candidate for field in _REQUIRED_EVENT_FIELDS):
            continue
        if candidate.get("eventType") not in EVENT_TYPES:
            continue
        title = candidate.get("title")
        if not isinstance(title, str) or not title.strip():
            continue
        confidence = candidate.get("confidence")
        if not isinstance(confidence, (int, float)) or not (0 <= confidence <= 1):
            continue
        events.append(candidate)

    return {
        "isAcademicallyRelevant": bool(raw.get("isAcademicallyRelevant", False)),
        "events": events,
    }
