# Prompt Management

## Versioning scheme

`PROMPT_VERSION` (`apps/document-worker/src/providers/ai/prompts.py`) is a
plain string constant, incremented whenever the prompt text changes in a
way that could affect extraction behavior. Every AI call passes it through
to `classify_and_extract()`, and every resulting candidate/job record
carries it (`DocumentProcessingJob.aiPromptVersion`,
`DOCUMENT_PROCESS_COMPLETED`'s `aiPromptVersion` field) — so a change in
extraction quality can always be correlated back to exactly which prompt
version produced it, without needing to re-read source-controlled prompt
history.

## Schema versioning (spec §57)

`AI_PROMPT_SCHEMA_VERSION` (env-configurable, default `v1`) is a separate
axis from the prompt text itself — it identifies the *shape* of
`EXTRACTION_TOOL_SCHEMA`'s output contract. `BusinessRulesService` records
it on every `DocumentProcessingJob` row it writes
(`aiSchemaVersion: this.config.get("AI_PROMPT_SCHEMA_VERSION")`), so a
future schema change (a new candidate field, say) can be distinguished
from a prompt-wording change even though both are versioned independently.

## What gets tracked per extraction (spec §57)

Every `DOCUMENT_PROCESS_COMPLETED` payload and the `DocumentProcessingJob`
row it produces carry: prompt version, model name, OCR confidence,
academically-relevant flag, and (indirectly, via `Event.processingMethod`)
whether the result was pure AI, pure rule, or hybrid. Never just "the AI
said so" with no provenance.

## Where prompts actually live

`apps/document-worker/src/providers/ai/prompts.py` — plain Python string
constants, not a database table or external prompt-management service.
Given this repo's current scale (one prompt, one model, one product), a
file is simpler to review/diff in a PR than any external tool would be;
revisiting that if/when multiple prompt variants need runtime A/B
switching is an explicit Phase 2 consideration, not a gap.

## Never parse arbitrary AI prose (spec §57)

The model is never asked to "describe the events you find" in free text —
`EXTRACTION_TOOL_SCHEMA` is passed as a forced tool-use schema, so the only
thing the model can return is a structurally valid call to
`record_candidate_events`. `validate_candidates()` re-validates the result
anyway before it's trusted further (see `docs/architecture/ai-architecture.md`).
