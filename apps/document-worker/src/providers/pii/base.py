"""PIIRedactionProvider contract. Kept behind this interface so redaction
implementation details never scatter through the rest of the pipeline — only
azure_language_provider.py (or a future replacement) knows about the
Azure AI Language SDK.

Redact a document's own PII (child/parent name, roll number, DOB, address,
phone number) before either OCR text or the raw document image reaches a
third-party AI provider (Claude/Azure AI Foundry). This is a distinct data
flow from apps/document-worker/src/providers/ai/prompts.py's
format_known_children() — that preamble is built by our own trusted code
from the account's own DB record and is never redacted; this provider only
ever sees text the OCR engine actually read off the uploaded document.

Batched by design: redact_lines() takes/returns a list in one call rather
than one call per line, since a single scanned page can have 40+ OCR lines
and this must not be one HTTP round trip per line.
"""

from __future__ import annotations

from typing import Protocol, TypedDict


class PIIEntity(TypedDict):
    category: str
    text: str
    offset: int
    length: int


class RedactionResult(TypedDict):
    redacted_text: str
    entities: list[PIIEntity]


class PIIRedactionProvider(Protocol):
    def redact_lines(self, lines: list[str]) -> list[RedactionResult]: ...
