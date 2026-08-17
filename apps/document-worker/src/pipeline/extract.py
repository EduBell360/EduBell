"""OCR -> AI classification/extraction orchestration (spec §23, §25-27, §30).
Implemented in Part 19 (OCR) and Part 20 (AI classification/extraction).

Will call the configured OCRProvider, branch HIGH/LOW confidence per spec §25,
then call the configured AIProvider to produce schema-validated candidate
events for NestJS's business-rules engine (Part 21) — AI is never the final
authority (spec §27, Business Rule 5).
"""

from __future__ import annotations

from typing import Any


def extract_candidate_events(file_path: str, mime_type: str, context: dict[str, Any]) -> dict[str, Any]:
    raise NotImplementedError("OCR/AI extraction pipeline lands in Part 19/20.")
