"""Test/offline AIProvider — returns a fixed, configurable candidate-events
structure instead of calling Claude. Distinct from NullAIProvider (always
"not relevant, no events"): this lets a local run or CI test exercise the
full extraction -> business-rules -> Event-creation path without a live
Claude key, mirroring FixtureOCRProvider's role for OCR (Part 19).
"""

from __future__ import annotations

from typing import Any

from .base import AIProvider

DEFAULT_RESULT: dict[str, Any] = {
    "isAcademicallyRelevant": True,
    "events": [
        {
            "title": "Mathematics Examination",
            "eventType": "EXAM",
            "date": "2026-03-14",
            "startTime": "09:00",
            "confidence": 0.95,
        },
    ],
}


class FixtureAIProvider(AIProvider):
    def __init__(self, result: dict[str, Any] | None = None) -> None:
        self._result = result if result is not None else DEFAULT_RESULT

    def classify_and_extract(
        self,
        prompt_version: str,
        ocr_text: str,
        context: dict[str, Any],
        document_bytes: bytes | list[bytes] | None = None,
        mime_type: str | None = None,
    ) -> dict[str, Any]:
        return {**self._result, "model": "fixture", "promptVersion": prompt_version}
