# AI Evaluation

## The 14 required test fixtures (spec §58, Part 24)

A shared, cross-runtime golden-fixture library at
`/fixtures/ai-documents/` — not owned by either `apps/api` or
`apps/document-worker`, since each fixture's `ai` block sits on the exact
contract boundary between the two (the Python worker produces this shape,
NestJS's `BusinessRulesService` consumes it). The 14 required scenarios:
school circular, exam timetable, holiday circular, olympiad circular,
competitive exam notice, assignment notice, multi-event circular,
poor-quality screenshot, irrelevant document, ambiguous child, multilingual
document, circular with multiple dates, circular with bullet-point
details, circular with tables. Each fixture pairs an OCR text/confidence
with a schema-valid AI candidate-events block and the expected
`BusinessRulesService` outcome (document status, events-created count,
per-event confidence outcome) against a given set of seeded children.

Deliberately exercises every child-matching tier (explicit name, unique
grade, "only child on the account", and the "do not guess" ambiguous
case), both OCR-confidence branches, all three confidence outcomes plus
`REJECTED`, every date-field shape, multi-event documents, and non-ASCII
(Devanagari) content.

## Contract-test harness design (CI-safe, no live network calls)

Two consuming suites, both entirely offline:

- `apps/document-worker/tests/test_fixture_documents.py` — validates that
  every fixture's `ai` block round-trips unchanged through
  `validate_candidates()` (i.e., a golden file is itself schema-valid —
  the actual contract a real Claude integration is required to produce),
  exercises the real HIGH/LOW OCR-confidence branch via
  `extract_candidate_events()` for each fixture's confidence value, and
  includes a regression test proving a corrupted golden event (a required
  field stripped) is actually rejected, not silently kept.
- `apps/api/src/business-rules/business-rules.fixtures.spec.ts` — feeds
  each fixture's `ai` block through `BusinessRulesService.
  handleProcessCompleted()` exactly as a real `DOCUMENT_PROCESS_COMPLETED`
  queue message would arrive, asserting the resulting `Document.status`,
  created `Event`s, and `confidenceOutcome`s all match the fixture's
  `expected` block.

Both use `FixtureOCRProvider`/`FixtureAIProvider` (Python) and a directly-
published queue message (TypeScript) — no live Claude, PaddleOCR, or
network call in either.

## Manual correction rate as a quality signal (spec §45)

Not yet instrumented as a first-class metric. Every parent edit to a
system-created event is already recorded in `EventChangeHistory`
(`changedBy: PARENT`, `changeType: UPDATE`) — the raw data a "how often do
parents correct AI-extracted events" metric would need already exists; a
dedicated aggregate metric surfacing it on the admin dashboard is an
explicit Phase 2 item (`docs/product/roadmap-phase2.md`), not built in
`AnalyticsService.computeCurrentMetrics()` yet.
