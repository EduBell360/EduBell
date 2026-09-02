"""Real Azure AI Foundry implementation, Python side (Phase 5 of the Azure
production plan) — the Azure-native alternative to claude_provider.py for
the heavy OCR-text-to-structured-candidate-events path.

Replicates two things from claude_provider.py:

- **Forced structured output**: EXTRACTION_TOOL_SCHEMA is a plain
  {name, description, input_schema} dict, trivially convertible to
  OpenAI/Foundry's function-calling shape with a forced tool_choice.
  validate_candidates() is already provider-agnostic — reused unchanged.
- **Vision fallback — a real design gap, not just a port**: Claude accepts
  raw PDFs as a native "document" content block; Azure OpenAI/Foundry chat
  completions only accept images. PDF pages are rasterized to PNG via
  PyMuPDF before being sent as image_url content blocks, on the
  vision-fallback path only (spec §25/§56 cost control — most documents
  never reach this path at all). Capped at PDF_VISION_MAX_PAGES: sending
  every page of a worst-case 30-page upload (UPLOAD_MAX_PDF_PAGES) as a
  separate full-resolution image would be a real, unbounded cost spike for
  documents this app expects to mostly be short circulars.

Cost optimization (Phase 5's model-tiering requirement, using Phase 2's
shared retry_with_backoff from day one since Foundry has its own TPM/RPM
quotas): routes to a cheap text-only deployment
(AZURE_FOUNDRY_DEPLOYMENT_TEXT) when there's no vision fallback needed, and
a stronger vision-capable deployment (AZURE_FOUNDRY_DEPLOYMENT_VISION) only
when document_bytes is populated — mirroring the existing
OCR-confidence-driven branch that already decides whether vision is needed
at all.
"""

from __future__ import annotations

import base64
import json
import logging
from typing import Any

from ...config import WorkerConfig
from .base import AIProvider
from .prompts import format_known_children, get_prompt
from .retry import retry_with_backoff
from .schema import EXTRACTION_TOOL_SCHEMA, validate_candidates

logger = logging.getLogger(__name__)

MAX_TOKENS = 4096

# Text-legibility/image-token-cost tradeoff for the rasterized pages sent on
# the vision-fallback path — higher DPI means more image tokens billed per
# page for marginal legibility gain past this point.
PDF_RASTER_DPI = 150

# See module docstring — bounds vision-fallback cost for a long PDF with
# poor OCR confidence. Extraction-relevant content (dates, event details)
# is expected to be front-loaded in the circulars this app processes.
PDF_VISION_MAX_PAGES = 5


def _tool_to_function(tool_schema: dict[str, Any]) -> dict[str, Any]:
    """Anthropic-style {name, description, input_schema} -> OpenAI/Azure's
    function-calling {type, function: {..., parameters}} shape."""
    return {
        "type": "function",
        "function": {
            "name": tool_schema["name"],
            "description": tool_schema["description"],
            "parameters": tool_schema["input_schema"],
        },
    }


def _rasterize_pdf_to_images(document_bytes: bytes) -> list[bytes]:
    import pymupdf  # deferred: optional/heavy dependency, only needed on this path

    images: list[bytes] = []
    with pymupdf.open(stream=document_bytes, filetype="pdf") as doc:
        for page in list(doc)[:PDF_VISION_MAX_PAGES]:
            pixmap = page.get_pixmap(dpi=PDF_RASTER_DPI)
            images.append(pixmap.tobytes(output="png"))
    return images


class AzureFoundryProvider(AIProvider):
    def __init__(self, config: WorkerConfig) -> None:
        missing = [
            name
            for name, value in [
                ("AZURE_FOUNDRY_ENDPOINT", config.azure_foundry_endpoint),
                ("AZURE_FOUNDRY_API_KEY", config.azure_foundry_api_key),
                ("AZURE_FOUNDRY_DEPLOYMENT_TEXT", config.azure_foundry_deployment_text),
                ("AZURE_FOUNDRY_DEPLOYMENT_VISION", config.azure_foundry_deployment_vision),
            ]
            if not value
        ]
        if missing:
            raise RuntimeError(
                f"AzureFoundryProvider selected (AI_PROVIDER=azure-foundry) but missing env vars: "
                f"{', '.join(missing)}. See .env.example."
            )
        self._config = config
        self._client = None  # lazily constructed to avoid the import cost when unused

    def _get_client(self):
        if self._client is None:
            from openai import (
                AzureOpenAI,  # deferred: optional/heavy dependency, only needed on this path
            )

            self._client = AzureOpenAI(
                azure_endpoint=self._config.azure_foundry_endpoint,
                api_key=self._config.azure_foundry_api_key,
                api_version=self._config.azure_foundry_api_version,
            )
        return self._client

    def classify_and_extract(
        self,
        prompt_version: str,
        ocr_text: str,
        context: dict[str, Any],
        document_bytes: bytes | None = None,
        mime_type: str | None = None,
    ) -> dict[str, Any]:
        client = self._get_client()
        system_prompt = get_prompt(prompt_version)

        content: list[dict[str, Any]] = []
        deployment = self._config.azure_foundry_deployment_text

        if document_bytes is not None and mime_type is not None:
            # Vision fallback (spec §25) -- only reached for low-OCR-confidence
            # documents, never for every upload (spec §25/§56 cost control).
            deployment = self._config.azure_foundry_deployment_vision
            images = _rasterize_pdf_to_images(document_bytes) if mime_type == "application/pdf" else [document_bytes]
            image_mime = "image/png" if mime_type == "application/pdf" else mime_type
            for image_bytes in images:
                content.append(
                    {
                        "type": "image_url",
                        "image_url": {"url": f"data:{image_mime};base64,{base64.b64encode(image_bytes).decode('ascii')}"},
                    },
                )
        known_children = format_known_children(context.get("children") or [])
        if known_children:
            content.append({"type": "text", "text": f"Known children on this account: {known_children}"})
        content.append({"type": "text", "text": f"OCR TEXT (may be empty if a document/image is attached above):\n\n{ocr_text}"})

        tool = _tool_to_function(EXTRACTION_TOOL_SCHEMA)

        # Phase 2 load resilience: a heavy-upload day can hit Foundry's own
        # TPM/RPM quotas or a transient 5xx/network blip -- retry those with
        # backoff rather than failing the whole document on one bad call.
        response = retry_with_backoff(
            lambda: client.chat.completions.create(
                model=deployment,
                max_completion_tokens=MAX_TOKENS,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": content},
                ],
                tools=[tool],
                tool_choice={"type": "function", "function": {"name": "record_candidate_events"}},
            ),
            retryable_exception_types=_connection_error_types(),
        )

        tool_calls = response.choices[0].message.tool_calls
        raw = json.loads(tool_calls[0].function.arguments) if tool_calls else {"isAcademicallyRelevant": False, "events": []}
        validated = validate_candidates(raw)

        return {**validated, "model": deployment, "promptVersion": prompt_version}


def _connection_error_types() -> tuple[type[Exception], ...]:
    import openai  # deferred: optional/heavy dependency

    return (openai.APIConnectionError,)
