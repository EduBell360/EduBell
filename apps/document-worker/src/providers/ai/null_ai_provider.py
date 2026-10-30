"""Test/offline AIProvider — returns an empty candidate structure instead of
calling Claude. Used by AI contract tests (Part 24) so CI never needs live
network access to Anthropic (spec §58).
"""

from __future__ import annotations

import logging
from typing import Any

from .base import AIProvider

logger = logging.getLogger(__name__)


class NullAIProvider(AIProvider):
    def classify_and_extract(
        self,
        prompt_version: str,
        ocr_text: str,
        context: dict[str, Any],
        document_bytes: bytes | list[bytes] | None = None,
        mime_type: str | None = None,
    ) -> dict[str, Any]:
        logger.warning("NullAIProvider.classify_and_extract called (prompt_version=%s) — returning empty stub.", prompt_version)
        return {"isAcademicallyRelevant": False, "events": [], "model": "null", "promptVersion": prompt_version}
