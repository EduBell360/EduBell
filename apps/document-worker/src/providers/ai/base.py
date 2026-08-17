"""AIProvider contract, Python side (spec §26-27, Decision D4). Mirrors the
Node-side apps/api/src/providers/ai/ai-provider.interface.ts contract in
spirit only — this is the heavy OCR-text-to-structured-candidate-events path
that runs entirely inside the worker; the Node-side AIProvider handles a
narrower, separate use case (ambiguous manual-entry classification).

AI never determines final DB state (spec §27) — classify_and_extract returns
a schema-validated candidate dict; NestJS's business-rules engine (Part 21)
is what actually persists an Event.
"""

from __future__ import annotations

from typing import Any, Protocol


class AIProvider(Protocol):
    def classify_and_extract(self, prompt_version: str, ocr_text: str, context: dict[str, Any]) -> dict[str, Any]: ...
