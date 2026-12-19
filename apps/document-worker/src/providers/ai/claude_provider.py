"""Real Claude implementation, Python side (spec §26). The only module in the
worker allowed to import the `anthropic` SDK.

Uses forced tool-use (tool_choice pinned to record_candidate_events) rather
than asking the model to emit JSON in prose and then parsing it — this is
what "AI outputs MUST conform to strict JSON schemas" (spec §57) actually
means in practice with a real model API: the schema is enforced at
generation time, not hoped for after the fact.
"""

from __future__ import annotations

import base64
import logging
from typing import Any

from ...config import WorkerConfig
from .base import AIProvider
from .prompts import format_known_children, get_prompt
from .retry import retry_with_backoff
from .schema import EXTRACTION_TOOL_SCHEMA, validate_candidates

logger = logging.getLogger(__name__)

# Room for a large datesheet (one event per date and grade) without truncation.
MAX_TOKENS = 16000


class ClaudeProvider(AIProvider):
    def __init__(self, config: WorkerConfig) -> None:
        if not config.claude_api_key:
            raise RuntimeError("ClaudeProvider selected (AI_PROVIDER=claude) but CLAUDE_API_KEY is not set. See .env.example.")
        self._config = config
        self._client = None  # lazily constructed to avoid the import cost when unused

    def _get_client(self):
        if self._client is None:
            import anthropic  # deferred: optional/heavy dependency, only needed on this path

            self._client = anthropic.Anthropic(api_key=self._config.claude_api_key)
        return self._client

    def classify_and_extract(
        self,
        prompt_version: str,
        ocr_text: str,
        context: dict[str, Any],
        document_bytes: bytes | list[bytes] | None = None,
        mime_type: str | None = None,
    ) -> dict[str, Any]:
        client = self._get_client()
        system_prompt = get_prompt(prompt_version)

        content: list[dict[str, Any]] = []
        if document_bytes is not None and mime_type is not None:
            # Vision fallback (spec §25) — only reached for low-OCR-confidence
            # documents, never for every upload (spec §25/§56 cost control).
            # Claude reads PDFs and images natively; no local rasterization
            # of PDF pages is needed on this worker's side -- EXCEPT when
            # document_bytes arrives as a list: that's a PDF with no text
            # layer whose pages were rasterized (and redacted) upstream in
            # pipeline/extract.py, so each page goes as its own image block
            # rather than one native PDF document block.
            if isinstance(document_bytes, list):
                for image_bytes in document_bytes:
                    content.append(
                        {
                            "type": "image",
                            "source": {"type": "base64", "media_type": "image/png", "data": base64.b64encode(image_bytes).decode("ascii")},
                        },
                    )
            else:
                content.append(
                    {
                        "type": "document" if mime_type == "application/pdf" else "image",
                        "source": {"type": "base64", "media_type": mime_type, "data": base64.b64encode(document_bytes).decode("ascii")},
                    },
                )
        known_children = format_known_children(context.get("children") or [])
        if known_children:
            content.append({"type": "text", "text": f"Known children on this account: {known_children}"})
        content.append({"type": "text", "text": f"OCR TEXT (may be empty if a document/image is attached above):\n\n{ocr_text}"})

        import anthropic  # deferred, see _get_client — only need the exception types here

        # Phase 2 load resilience: a heavy-upload day can hit Anthropic's
        # rate limits or a transient 5xx/network blip — retry those with
        # backoff rather than failing the whole document on one bad call.
        # Never retries a real rejection (bad request, auth failure, etc.)
        # — see retry_with_backoff's docstring.
        response = retry_with_backoff(
            lambda: client.messages.create(
                model=self._config.claude_model,
                max_tokens=MAX_TOKENS,
                system=system_prompt,
                tools=[EXTRACTION_TOOL_SCHEMA],
                tool_choice={"type": "tool", "name": "record_candidate_events"},
                messages=[{"role": "user", "content": content}],
            ),
            retryable_exception_types=(anthropic.APIConnectionError,),
        )

        # Fail the document rather than report a cut-off or declined read as "no events".
        if response.stop_reason in ("max_tokens", "refusal"):
            raise RuntimeError(f"Claude did not finish reading the document (stop_reason={response.stop_reason}).")

        tool_use = next((block for block in response.content if getattr(block, "type", None) == "tool_use"), None)
        raw = tool_use.input if tool_use is not None else {"isAcademicallyRelevant": False, "events": []}
        validated = validate_candidates(raw)

        return {**validated, "model": self._config.claude_model, "promptVersion": prompt_version}
