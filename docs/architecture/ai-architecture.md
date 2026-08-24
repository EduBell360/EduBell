# AI Architecture

See `docs/ai/ai-provider.md`, `docs/ai/prompt-management.md`, and
`docs/ai/evaluation.md` for the three sub-topics this document ties
together.

## Two AIProvider interfaces, two different jobs

**Python worker side** (`apps/document-worker/src/providers/ai/`) — the
heavy job: given OCR text (or raw document bytes on the vision-fallback
path) plus context, produce a schema-validated `{isAcademicallyRelevant,
events[]}` structure. `ClaudeProvider` (real, forced tool-use so the model
can't return free-form prose), `FixtureAIProvider` (configurable canned
result, used by every offline/CI test), `NullAIProvider` (always "not
relevant, no events" — the safest possible default).

**Node/API side** (`apps/api/src/providers/ai/`) — a narrower job:
ambiguous-manual-entry classification, a separate use case from the
worker's extraction pipeline. Same `ClaudeProvider`/`NullAIProvider` naming
convention, but a distinct interface — the two sides are never meant to
share an implementation, only a naming/abstraction *style*.

## AI is never the final authority (spec §27, Business Rule 5)

Neither `AIProvider` implementation ever writes to Postgres — the worker
has no database access at all (Decision D4). `BusinessRulesService`
(Node side) is the only place a candidate event becomes a real `Event`
row, and it independently re-validates every field the AI produced
(event type against the real enum, child assignment via deterministic
name/grade matching, confidence via a combined-signal score) before
persisting anything. A malformed or hallucinated candidate degrades to
"skipped," never a crash and never a bad `Event` row.

## Classification vs. extraction vs. vision-fallback paths

One AI call per document (`classify_and_extract`), branching only on
*what's sent*, not on separate calls: OCR confidence at or above
`OCR_CONFIDENCE_THRESHOLD` sends text only (cheaper, no vision tokens);
below it, sends the raw document bytes alongside whatever text OCR did
manage to extract (spec §25's vision-LLM fallback). The prompt itself
doesn't change between these two paths — only the payload does.

## Strict schema enforcement (spec §57)

`EXTRACTION_TOOL_SCHEMA` (`apps/document-worker/src/providers/ai/
schema.py`) is passed as an Anthropic tool's `input_schema` so the model is
constrained at generation time via forced `tool_choice` — the model
literally cannot return free-form prose as its answer. `validate_candidates()`
re-validates defensively anyway (never trust a vendor response blindly): a
candidate missing a required field, with an unrecognized `eventType`, an
out-of-range confidence, or a blank title is dropped from the batch — one
bad candidate degrades, the rest of the batch still gets through.
