"""Real Azure AI Language PII-detection implementation.

Verified live against this project's existing Azure AI Foundry account
(kind: AIServices, provisioned for Phase 5's OpenAI-compatible model
deployments) before building this: the SAME API key that authenticates
AZURE_FOUNDRY_ENDPOINT (a `<resource>.openai.azure.com` host) also works
against that resource's generic Cognitive Services host,
`<resource>.cognitiveservices.azure.com`, for the Language
`:analyze-text` (PiiEntityRecognition) REST path — confirmed with a real
POST returning a genuine PiiEntityRecognitionResults payload. So this
provider takes its own AZURE_LANGUAGE_ENDPOINT (the cognitiveservices.azure.com
host) but deliberately reuses `azure_foundry_api_key` as the credential —
no second secret to provision or rotate.

Known, deliberate gap in Azure's own PII categories: there is no dedicated
category for a school-issued roll number/ID (confirmed live -- a real admit
card roll number like "GJ0207-01-F-113" was not tagged by the NER model at
all). A small supplementary regex catches ID-shaped tokens (alphanumeric
blocks joined by "-"/"/") as a defense-in-depth measure alongside whatever
Azure's model returns -- this is not a general-purpose PII regex, just a
narrow safety net for the one category class Azure's model demonstrably
misses.
"""

from __future__ import annotations

import logging
import re

from ...config import WorkerConfig
from .base import PIIEntity, PIIRedactionProvider, RedactionResult

logger = logging.getLogger(__name__)

# Azure AI Language's synchronous analyze-text endpoint on this deployed
# resource rejects anything over 5 documents per call: confirmed live via
# InvalidDocumentBatch ("Batch request contains too many records. Max 5
# records are permitted.") once this path actually ran in production --
# the original 25 was an unverified guess (see prior revision's comment).
BATCH_SIZE = 5

REDACTION_CHAR = "*"

# Narrow safety net for school-issued roll numbers/IDs, which Azure's PII
# model has no dedicated category for (confirmed live -- a real admit-card
# roll number was not tagged at all -- see module docstring). Requires BOTH
# a digit and a letter somewhere in the token (excludes plain hyphenated
# English words like "well-known", AND -- critically -- plain dates like
# "12-03-2026", which must reach the AI unredacted since event extraction is
# literally about dates; a bare date isn't PII on its own the way Azure's own
# DateOfBirth category, which is contextual rather than pattern-based,
# correctly requires more than just "looks like a date"). Also requires 3+
# total hyphen/slash-joined segments, not 2 -- a 2-segment token like
# "Class-1A"/"Grade-3B" is exactly the kind of class/grade label the AI
# needs to see for its own grade-matching extraction (business-rules'
# child-matcher), not a roll number, and must not be swept up here.
ROLL_NUMBER_PATTERN = re.compile(
    r"\b(?=[A-Za-z0-9/-]*\d)(?=[A-Za-z0-9/-]*[A-Za-z])[A-Za-z0-9]{2,}(?:[-/][A-Za-z0-9]+){2,}\b"
)


def _regex_entities(text: str, already_covered: list[tuple[int, int]]) -> list[PIIEntity]:
    entities: list[PIIEntity] = []
    for match in ROLL_NUMBER_PATTERN.finditer(text):
        start, end = match.span()
        if any(start < c_end and end > c_start for c_start, c_end in already_covered):
            continue  # overlaps an entity Azure's model already found
        entities.append({"category": "IDNumber", "text": match.group(), "offset": start, "length": end - start})
    return entities


def _apply_redactions(text: str, entities: list[PIIEntity]) -> str:
    redacted = text
    for entity in sorted(entities, key=lambda e: e["offset"], reverse=True):
        start, end = entity["offset"], entity["offset"] + entity["length"]
        redacted = redacted[:start] + REDACTION_CHAR * (end - start) + redacted[end:]
    return redacted


class AzureLanguagePIIProvider(PIIRedactionProvider):
    def __init__(self, config: WorkerConfig) -> None:
        missing = [
            name
            for name, value in [
                ("AZURE_LANGUAGE_ENDPOINT", config.azure_language_endpoint),
                ("AZURE_FOUNDRY_API_KEY", config.azure_foundry_api_key),
            ]
            if not value
        ]
        if missing:
            raise RuntimeError(
                f"AzureLanguagePIIProvider selected (PII_REDACTION_PROVIDER=azure-language) but missing env vars: "
                f"{', '.join(missing)}. See .env.example."
            )
        self._config = config
        self._client = None  # lazily constructed to avoid the import cost when unused

    def _get_client(self):
        if self._client is None:
            from azure.ai.textanalytics import (
                TextAnalyticsClient,  # deferred: optional/heavy dependency, only needed on this path
            )
            from azure.core.credentials import AzureKeyCredential

            self._client = TextAnalyticsClient(
                endpoint=self._config.azure_language_endpoint,
                credential=AzureKeyCredential(self._config.azure_foundry_api_key),
            )
        return self._client

    def redact_lines(self, lines: list[str]) -> list[RedactionResult]:
        if not lines:
            return []
        client = self._get_client()
        results: list[RedactionResult] = []
        for batch_start in range(0, len(lines), BATCH_SIZE):
            batch = lines[batch_start : batch_start + BATCH_SIZE]
            documents = [{"id": str(i), "text": line, "language": "en"} for i, line in enumerate(batch)]
            response = client.recognize_pii_entities(documents)
            for line, doc_result in zip(batch, response, strict=True):
                if getattr(doc_result, "is_error", False):
                    logger.warning("Azure AI Language PII detection failed for a line — leaving it unredacted: %s", doc_result)
                    results.append({"redacted_text": line, "entities": []})
                    continue
                entities: list[PIIEntity] = [
                    {
                        "category": entity.category,
                        "text": entity.text,
                        "offset": entity.offset,
                        "length": entity.length,
                    }
                    for entity in doc_result.entities
                ]
                entities.extend(_regex_entities(line, [(e["offset"], e["offset"] + e["length"]) for e in entities]))
                redacted_text = _apply_redactions(line, entities) if entities else line
                results.append({"redacted_text": redacted_text, "entities": entities})
        return results
