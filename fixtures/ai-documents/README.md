# AI/OCR Test Fixtures (Part 24, spec §58/§61)

Golden fixtures for the 14 document scenarios spec §58 requires, plus the
expected outcome of running each through the full OCR → AI extraction →
business-rules pipeline. This is a **shared library**, not owned by either
`apps/document-worker` or `apps/api` — each fixture's `ai` block is a
schema-conformant payload on the contract boundary between the Python worker
(which produces it) and NestJS's `BusinessRulesService` (which consumes it),
so both sides test against the exact same golden file rather than
hand-maintaining two versions that could drift apart. See `manifest.json`
for the full list.

Consumed by:
- `apps/document-worker/tests/test_fixture_documents.py` — validates every
  fixture's `ai` block is itself schema-valid (`validate_candidates()`
  round-trips it unchanged) and exercises the OCR-confidence HIGH/LOW branch
  (spec §25) via `extract_candidate_events()` using `FixtureOCRProvider` +
  `FixtureAIProvider`.
- `apps/api/src/business-rules/business-rules.fixtures.spec.ts` — feeds each
  fixture's `ai` block into `BusinessRulesService.handleProcessCompleted()`
  (as if it were a real `DOCUMENT_PROCESS_COMPLETED` queue message) against
  the fixture's `children`, and asserts the resulting `Document.status`,
  created-event count, and per-event `confidenceOutcome` match `expected`.

Both test suites run entirely offline against these files — no live
Claude/PaddleOCR/network calls, per spec §58 ("CI-safe").

## Fixture shape

```jsonc
{
  "documentType": "...",           // one of the 14 spec §58 scenarios
  "description": "...",            // why this fixture exists / what it exercises
  "ocr": { "text": "...", "confidence": 0.0-1.0 },
  "ai": {                          // schema-valid per schema.py's EXTRACTION_TOOL_SCHEMA
    "isAcademicallyRelevant": true,
    "events": [ { "title", "eventType", "date", "startTime", "endTime",
                  "deadline", "location", "childClues", "description",
                  "sourcePage", "confidence" } ]
  },
  "children": [ { "firstName", "lastName", "grade" } ],  // seeded on the test account
  "expected": {
    "documentStatus": "COMPLETED | REVIEW_REQUIRED | REJECTED | FAILED",
    "eventsCreatedCount": 0,
    "eventOutcomes": ["AUTO_ACCEPT" | "REVIEW_REQUIRED", ...],  // one per created event, in order
    "notes": "why this fixture lands on this outcome"
  }
}
```

## Coverage this library deliberately exercises

- **Child-matching tiers** (`apps/api/src/business-rules/child-matcher.ts`):
  explicit name (#1, #2, #5, #6, #7, #11, #12, #13, #14), unique grade
  mention (#4), "only child on the account" (#3, #8), and the "do not guess"
  ambiguous case (#10).
- **OCR confidence branch** (spec §25): HIGH text-only path (all fixtures
  except #8), LOW vision-fallback path (#8, `ocr.confidence` below
  `OCR_CONFIDENCE_THRESHOLD`).
- **Confidence routing outcomes** (`confidence-scoring.ts`): `AUTO_ACCEPT`
  (#1-7, #11-14), `FAILED`→skipped→`REVIEW_REQUIRED` document status (#8),
  ambiguous-child skip→`REVIEW_REQUIRED` (#10), `REJECTED` for a
  not-academically-relevant document (#9).
- **Date-field shapes**: date-only (#1-3, #5, #7 partially, #13),
  deadline-only (#4, #6, #14), both date+deadline present (#12), an
  unparseable date string (#8).
- **Multi-event documents**: #2, #7, #14 each produce more than one `Event`.
- **Non-ASCII content**: #11 carries Devanagari text in `title`/`description`
  to prove the pipeline and Prisma layer don't mangle or reject it.
