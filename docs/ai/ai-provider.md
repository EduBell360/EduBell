# AI Provider

See `docs/architecture/ai-architecture.md` for the two-interfaces overview.
This document is the `AIProvider` contract reference.

## Python worker interface

```python
class AIProvider(Protocol):
    def classify_and_extract(
        self,
        prompt_version: str,
        ocr_text: str,
        context: dict[str, Any],
        document_bytes: bytes | None = None,
        mime_type: str | None = None,
    ) -> dict[str, Any]: ...
```

Returns `{isAcademicallyRelevant: bool, events: [...], model: str,
promptVersion: str}` — see `docs/ai/prompt-management.md` for the schema
those `events` entries must conform to. `document_bytes`/`mime_type` are
only populated on the vision-fallback path (spec §25) — never sent to an
AI provider except via that explicit, deliberate path.

## Implementations

| Class | Behavior |
|---|---|
| `ClaudeProvider` | Real Anthropic API call, forced tool-use (`EXTRACTION_TOOL_SCHEMA`), credential-gated on `CLAUDE_API_KEY` |
| `FixtureAIProvider` | Returns a configurable canned result — used by every offline/CI test, including the Part 24 fixture library |
| `NullAIProvider` | Always `{isAcademicallyRelevant: false, events: []}` — the safest possible default, used when `AI_PROVIDER=null` |

Selected via `AI_PROVIDER` (`claude`|`fixture`|`null`) in
`packages/config/src/env.schema.ts`, wired through a small `factory.py`.

## Node-side interface

A separate, narrower interface in `apps/api/src/providers/ai/` for
ambiguous-manual-entry classification — not the document-extraction
pipeline above. Same naming convention (`ClaudeProvider`/`NullAIProvider`),
deliberately not shared code with the Python side (Decision D4: no
cross-runtime code sharing, contract mirrored instead where the two
genuinely need to agree, e.g. `EventType` values).

## Adding a new AI provider

1. Implement the `AIProvider` protocol/interface for the runtime you're
   adding to.
2. Register it in that runtime's factory (`factory.py` or
   `providers.module.ts`'s `useFactory`), keyed on a new `AI_PROVIDER`
   value.
3. Nothing else changes — every consumer depends on the interface, never
   the concrete class.
