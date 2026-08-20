# Phase 2 Roadmap & Known Limitations

## Phase 2 extension points (spec §67)

Deliberately designed for but not built in MVP — none of these require an
architecture change to add later, only new code within the existing
provider-abstraction/module boundaries:

- **WhatsApp document ingestion** — a parent forwarding a circular
  directly to a WhatsApp Business number instead of using the mobile
  app's upload screen. The document pipeline (validation → scan → OCR →
  AI → business rules) is already ingestion-source-agnostic; this is a
  new intake path into the same `DocumentsService.upload()` contract, not
  a new pipeline.
- **Email ingestion** — same shape as WhatsApp ingestion, a school
  emailing a circular directly.
- **Calendar sync** (Google/Apple/Outlook) — EduBell's events are already
  structured with start/end/deadline datetimes; a sync adapter is new
  code, not a schema change.
- **Multilingual UI** — the AI extraction pipeline already tolerates
  non-English document content (verified via a dedicated fixture, Part
  24); the *UI chrome* itself is English-only today.
- **Multi-guardian accounts UI** — `AccountMember` already models role
  per account-member; MVP just enforces exactly one row per account via a
  unique constraint. Relaxing that constraint plus building an invite flow
  is the Phase 2 work, not a schema migration.
- **School discovery/integrations** — `School` stays deliberately minimal
  reference data (spec §14); a real schools directory/integration API is
  future scope.
- **AI learning from corrections** — every parent edit to a system-created
  event is already recorded in `EventChangeHistory`; using that as
  training/prompt-tuning signal is not implemented.
- **Personalized insights/recommendations** — no recommendation engine
  exists; `AnalyticsDailySnapshot` is aggregate/de-identified by design and
  isn't a per-parent behavioral store.
- **Analytics warehouse** — the admin dashboard reads directly from
  `AnalyticsService.computeCurrentMetrics()`/daily snapshots; a dedicated
  warehouse/BI layer is future scope.
- **Additional OCR/AI providers** — the `OCRProvider`/`AIProvider`
  interfaces already support swapping in a second vendor via the existing
  `*_PROVIDER` env-var factory pattern.

## Known limitations as of this state of the repo

Carried forward explicitly (not silently dropped) since Part 35's full
launch-readiness review was skipped at the user's direction:

- **Nothing has been deployed to Azure.** Part 33 was explicitly deferred.
  `infrastructure/azure/*.bicep` was written but never syntax-checked (no
  `az`/`bicep` CLI was available in this build environment) or deployed;
  `apps/api/Dockerfile` builds through its second-to-last step but has a
  known, unresolved bug in its final `prisma generate` step (a
  pnpm-virtual-store/Prisma CLI path-resolution issue against the
  `pnpm deploy`-pruned output — see the Part 32 entry in the root README's
  §37 build log for the exact failure).
- **Auth0's real ROPG path is untested against a live tenant.** Every
  other Part 5+ feature was built and tested against `AUTH_MODE=local`
  (the dev HS256 signer); the JWKS-verification half of the real Auth0
  path is unit-tested against a self-generated RSA keypair standing in for
  Auth0's real signing key, but the token-issuance half has never talked
  to a real Auth0 tenant.
- **No storage-retention purge job exists yet.** Soft-delete
  (`deletedAt`) is enforced everywhere the data model requires it, but
  nothing yet actually deletes the underlying storage objects (quarantine/
  processing copies) or hard-deletes long-soft-deleted rows on a schedule.
- **Every real-vendor provider implementation
  (`CloudflareR2Provider`, `AzureServiceBusProvider`,
  `FcmApnsPushProvider`, real WhatsApp/OTP/email HTTP providers,
  `ClaudeProvider`, `PaddleOCRProvider`'s image-inference path) is
  code-complete and unit-tested against the vendor's documented
  request/response shape, but has never made a real call to that vendor**
  — by design ("mock everything for now" was a standing decision
  throughout this build), not because the code doesn't exist.
- **No live device/simulator testing.** Every mobile screen was verified
  by typechecking the whole workspace and fetching Metro's bundle
  directly to confirm the dependency graph resolves — no iOS Simulator,
  Android Emulator, or physical device was available in this build
  environment.
- **The full manual QA pass (16 screens × 19 critical flows ×
  Business Rules 1-15) that Part 35 calls for was never performed** —
  everything above this line was verified live via `curl`/Jest/pytest/
  Metro against real (local) Postgres, ClamAV, and the actual codebase,
  which is a strong but not equivalent substitute for that final review.
