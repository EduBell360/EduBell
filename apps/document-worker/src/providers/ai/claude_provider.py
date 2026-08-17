"""Real Claude implementation, Python side (spec §26). The only module in the
worker allowed to import the `anthropic` SDK. Implements versioned prompts
for academic-relevance classification and event extraction, with strict
JSON-schema validation of the response (spec §57) — built out fully in
Part 20 alongside vision-fallback support for low-OCR-confidence documents.
"""

from __future__ import annotations

from typing import Any

from ...config import WorkerConfig
from .base import AIProvider


class ClaudeProvider(AIProvider):
    def __init__(self, config: WorkerConfig) -> None:
        if not config.claude_api_key:
            raise RuntimeError("ClaudeProvider selected (AI_PROVIDER=claude) but CLAUDE_API_KEY is not set. See .env.example.")
        self._config = config
        self._client = None  # lazily constructed in Part 20 to avoid import cost when unused

    def classify_and_extract(self, prompt_version: str, ocr_text: str, context: dict[str, Any]) -> dict[str, Any]:
        raise NotImplementedError("ClaudeProvider.classify_and_extract lands in Part 20.")
