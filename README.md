# EduBell — Parent Academic Event Assistant (India)

EduBell turns Indian parents' school and academic communications — circulars,
PDFs, WhatsApp documents, screenshots — into organized, actionable events for
their children. It is a **parent-focused** academic event manager, not a
school management system or a generic family calendar.

> **Status**: Part 1 of the build (monorepo & infra scaffold) is complete.
> Most sections below are placeholders that get filled in as later parts of
> the build land — see [Build Roadmap](#37-build-roadmap--current-status).
> The authoritative implementation plan lives at
> `~/.claude/plans/below-is-the-prompt-distributed-firefly.md` for this project.

## Table of Contents

1. [Product Overview](#1-product-overview)
2. [Goals & Non-Goals](#2-goals--non-goals)
3. [MVP Scope](#3-mvp-scope)
4. [Out of Scope (Phase 2+)](#4-out-of-scope-phase-2)
5. [Architecture Overview](#5-architecture-overview)
6. [High-Level Architecture Diagram](#6-high-level-architecture-diagram)
7. [Document Processing Architecture](#7-document-processing-architecture)
8. [Auth Flow](#8-auth-flow)
9. [Notification Flow](#9-notification-flow)
10. [Analytics Flow](#10-analytics-flow)
11. [Database ER Diagram](#11-database-er-diagram)
12. [Data Flow Overview](#12-data-flow-overview)
13. [Technology Stack](#13-technology-stack)
14. [Technology Rationale](#14-technology-rationale)
15. [Repository Structure](#15-repository-structure)
16. [Database Architecture](#16-database-architecture)
17. [Storage Architecture](#17-storage-architecture)
18. [Queue Architecture](#18-queue-architecture)
19. [AI Architecture](#19-ai-architecture)
20. [OCR Architecture](#20-ocr-architecture)
21. [Environment Variables Reference](#21-environment-variables-reference)
22. [Local Development Setup](#22-local-development-setup)
23. [Running Database Migrations](#23-running-database-migrations)
24. [Running the Mobile App](#24-running-the-mobile-app)
25. [Running the API](#25-running-the-api)
26. [Running the Document Worker](#26-running-the-document-worker)
27. [Running Tests](#27-running-tests)
28. [CI/CD Pipeline](#28-cicd-pipeline)
29. [Deployment Architecture](#29-deployment-architecture)
30. [Observability & Logging](#30-observability--logging)
31. [Data Retention Policy](#31-data-retention-policy)
32. [Privacy & Consent](#32-privacy--consent)
33. [Security Model](#33-security-model)
34. [Cost Optimization Strategy](#34-cost-optimization-strategy)
35. [Scalability Strategy](#35-scalability-strategy)
36. [Phase 2 Roadmap & Known Limitations](#36-phase-2-roadmap--known-limitations)
37. [Build Roadmap & Current Status](#37-build-roadmap--current-status)

## 1. Product Overview

Parents upload school communications; EduBell validates, quarantines, scans,
OCRs, classifies, detects events, extracts structured fields, matches each
event to exactly one child, scores confidence, and either auto-accepts the
event or asks the parent to review it — always preserving a link back to the
source document. Parents can also manually add/edit/delete academic events
through a constrained "Add Academic Event" flow (not a generic calendar).
Full detail: `docs/product/product-overview.md` (placeholder, Part 34).

## 2. Goals & Non-Goals

**Goal**: make Indian parents' academic planning easier by automatically
turning school/academic communications into organized, actionable events.
**Non-goals**: this is not a school management system, not a generic family
calendar, and does not require a school type (CBSE/ICSE/State/International)
for core functionality.

## 3. MVP Scope

See `docs/product/mvp-scope.md` (placeholder, Part 34) and the full roadmap
in [§37](#37-build-roadmap--current-status).

## 4. Out of Scope (Phase 2+)

WhatsApp document forwarding/ingestion, email ingestion, Google/Apple/Outlook
Calendar sync, multilingual UI, multi-parent/guardian accounts UI, school
discovery/integrations, AI learning from corrections, personalized
insights/recommendations, analytics warehouse, additional OCR/AI providers.
Designed for (extension points exist) but deliberately not built in MVP.

## 5. Architecture Overview

See `docs/architecture/architecture-overview.md` (placeholder, Part 34).

## 6. High-Level Architecture Diagram

```mermaid
flowchart TD
    Mobile["React Native Mobile App (Expo)"] --> Auth0["Auth0 Authentication"]
    Mobile --> API["NestJS API (/api/v1)"]
    Auth0 --> API
    API --> DB[("Supabase PostgreSQL")]
    API --> Storage[("Cloudflare R2 — private documents")]
    API --> Queue["Azure Service Bus"]
    Queue --> Worker["Python Document-Processing Worker"]
    Worker --> Storage
    Worker --> OCR["OCR (PaddleOCR)"]
    Worker --> AI["Claude API"]
    Worker --> Queue
    API --> Notif["Notification Engine"]
    Notif --> Push["Push (FCM/APNs)"]
    Notif --> WhatsApp["WhatsApp (weekly summary)"]
    API --> Admin["Admin Web App"]
```

## 7. Document Processing Architecture

See `docs/architecture/document-processing.md` (placeholder, Part 34; pipeline
built out across Parts 15–24). Real diagram lands there once the pipeline is
implemented.

## 8. Auth Flow

Full sequence diagram and the Auth0 Resource-Owner-Password-Grant mechanism
(and the one manual Auth0 dashboard step it requires) are in
`docs/architecture/security.md`. Summary: our own `OtpChallengeService` owns
OTP generation/hashing/verification (bcrypt hash + TTL in `otp_challenges`,
never the raw code); Auth0 (via `AuthTokenService`) is the sole session-token
issuer/verifier once OTP verification succeeds. `AUTH_MODE=local` (dev
default) signs its own HS256 tokens so the whole flow works with zero Auth0
setup — enforced (by the env schema, not just convention) to never run in
`NODE_ENV=production`.

## 9. Notification Flow

See `docs/architecture/notifications.md` (placeholder, Part 34; built out in
Parts 25–27).

## 10. Analytics Flow

See `docs/architecture/analytics.md` (placeholder, Part 34; built out in
Part 29).

## 11. Database ER Diagram

See `docs/database/erd.md` for the full Mermaid ER diagram (Part 2).

## 12. Data Flow Overview

Upload → validate → quarantine → scan → normalize → OCR → classify → detect
events → extract fields → child-match → confidence-score → auto-accept or
human review → persisted Event, always traceable back to its source document
and page. Manual entries skip the document pipeline entirely but still flow
through the same deterministic academic-category gate and event model.

## 13. Technology Stack

| Layer | Choice |
|---|---|
| Mobile | React Native + TypeScript, Expo (managed) |
| Backend | Node.js + NestJS + TypeScript |
| Database | Supabase PostgreSQL |
| Object storage | Cloudflare R2 (S3-compatible) |
| Compute | Azure Container Apps (scale-to-zero) |
| Document processing | Separate Python worker, Dockerized |
| Queue | Azure Service Bus |
| Auth | Auth0 (phone + OTP) |
| AI | Claude, behind an `AIProvider` abstraction |
| OCR | PaddleOCR (open-source, self-hosted), vision-LLM fallback |
| Notifications | FCM/APNs + WhatsApp, both behind provider abstractions |
| Malware scan | ClamAV (self-hosted) |
| Monorepo tooling | pnpm workspaces + Turborepo |
| ORM | Prisma |
| Mobile navigation | Expo Router |
| IaC | Bicep |

## 14. Technology Rationale

See the "Key Architectural Decisions" section of the build plan
(`~/.claude/plans/below-is-the-prompt-distributed-firefly.md`, Decisions
D1–D9) for the reasoning behind each non-spec-mandated choice (ORM, malware
scanner, worker/DB boundary, monorepo tooling, mobile navigation, OTP
storage, IaC, admin delivery). Expanded into this doc in Part 34.

## 15. Repository Structure

```text
apps/
  mobile/            React Native (Expo) app — 16 MVP screens
  api/               NestJS API — 11 feature modules + provider abstraction layer
  document-worker/   Python OCR/AI processing worker (Dockerized)
  admin/             Vite + React admin dashboard (aggregate metrics only)

packages/
  shared-types/      Cross-app TypeScript enums/models
  validation/        Shared class-validator rules (e.g. academic-category gate)
  config/            Typed, validated environment schema
  logging/           Structured logging with mandatory redaction rules
  api-client/        Typed fetch wrapper used by mobile (and admin)
  ui/                Minimal shared design tokens/components
  database/          Prisma schema, migrations, seed script

infrastructure/
  azure/ database/ storage/ queues/   IaC and infra-as-config (Part 33)

docs/
  architecture/ database/ api/ ai/ security/ product/   Deep-dive docs

scripts/             Local dev / seeding helper scripts
```

## 16. Database Architecture

Supabase PostgreSQL, schema managed via Prisma migrations
(`packages/database/prisma/schema.prisma`). 15 tables covering accounts,
children, schools, documents/processing jobs, events/change history, OTP
challenges, notification preferences/jobs, consent records, and audit/config/
analytics. Full reference: `docs/database/database-schema.md`; diagram:
`docs/database/erd.md`. Every event's `childId` FK is `NOT NULL` and
cascades from `children` — Business Rule 1 ("every event belongs to exactly
one child") is enforced at the database level, not just in application code.

## 17. Storage Architecture

`StorageProvider` interface (`apps/api/src/providers/storage/`) with
`LocalDiskStorageProvider` (dev) and `CloudflareR2Provider` (staging/prod).
Logical prefixes: `quarantine/`, `processing/`, `canonical/`. All documents
are private; access only via short-lived signed URLs.

## 18. Queue Architecture

`QueueProvider` interface (`apps/api/src/providers/queue/`) with
`LocalInProcessQueueProvider` (dev) and `AzureServiceBusProvider`
(staging/prod). Three-hop pipeline: `document.scan.requested` →
`document.scan.completed` → `document.process.requested` →
`document.process.completed` (see Decision D4 — the worker never touches
Postgres directly).

## 19. AI Architecture

`AIProvider` interfaces on both the Node side (narrow, ambiguous-case
classification) and the Python worker side (the heavy OCR-text →
structured-candidate pipeline), both backed by `ClaudeProvider`. AI produces
schema-validated candidates only — it never determines final database state
(spec §27, Business Rule 5). Full detail in `docs/architecture/ai-architecture.md`
(placeholder, Part 34; built out in Parts 4, 20–21).

## 20. OCR Architecture

`OCRProvider` interface, Python-worker-side only, with `PaddleOCRProvider`
(real, self-hosted, open-source) and `FixtureOCRProvider` (tests/CI). OCR-first;
vision-LLM fallback only for low-confidence documents. Built out in Part 19.

## 21. Environment Variables Reference

See `.env.example` at the repo root — every variable is grouped by provider
with inline comments. Validated at startup via `packages/config`
(`packages/config/src/env.schema.ts`); a misconfigured deployment fails fast
with a readable error rather than failing deep inside a provider.

## 22. Local Development Setup

Prerequisites: Node ≥20, pnpm 9 (`npm install -g pnpm`), Docker, Python ≥3.11
(for running the worker outside Docker).

```bash
cp .env.example .env
pnpm install
docker compose up -d          # Postgres + ClamAV
pnpm prisma:migrate           # applies the full schema (see docs/database/)
pnpm dev                      # runs every app's dev script via Turborepo
```

Everything defaults to dev-safe local/mock providers (`OTP_PROVIDER=mock`,
`STORAGE_PROVIDER=local`, `QUEUE_PROVIDER=local`, `WHATSAPP_PROVIDER=console`,
`PUSH_PROVIDER=console`) so the whole stack runs with **no vendor accounts**
except an Auth0 tenant (needed for real session tokens, see Decision D1) and
a Claude API key (needed once AI classification/extraction lands in Part 4/20).

## 23. Running Database Migrations

```bash
pnpm prisma:migrate     # apply migrations to your local dev DB
pnpm prisma:studio      # browse data
pnpm prisma:seed        # loads reference data (a handful of illustrative schools/boards)
```

## 24. Running the Mobile App

```bash
pnpm --filter @edubell/mobile start
```

Then press `i`/`a`/`w` for iOS Simulator / Android Emulator / web, or scan
the QR code with Expo Go. All 16 MVP screens are reachable via navigation
even before their real logic lands (each currently renders a placeholder
noting which build part wires it up).

## 25. Running the API

```bash
pnpm --filter @edubell/api start:dev
```

API listens on `http://localhost:3000/api/v1`; Swagger UI at
`http://localhost:3000/api/docs`.

## 26. Running the Document Worker

```bash
# Directly (requires Python ≥3.11 and `pip install -e .` from apps/document-worker):
python -m src.main

# Or via Docker (recommended — bakes in PaddleOCR model + all deps):
docker build -t edubell-document-worker apps/document-worker
docker run --env-file .env edubell-document-worker
```

## 27. Running Tests

```bash
pnpm test                                  # all TS unit tests via Turborepo
pnpm --filter @edubell/api test            # API unit tests only
cd apps/document-worker && pytest          # worker unit tests
```

Current coverage (Part 3): `@edubell/validation` (the academic-event-category
gate and phone-number validator), `@edubell/config` (env schema fail-fast
behavior), `@edubell/logging` (mandatory OTP/phone redaction), and
`@edubell/api-client` (auth header attachment, error handling). API/mobile/
worker test coverage grows alongside each feature part.

End-to-end tests covering the 19 critical flows (spec §61) land in Part 31.

## 28. CI/CD Pipeline

See `docs/architecture/deployment.md` (placeholder, Part 34; pipelines built
in Part 32 — GitHub Actions PR checks + merge/deploy workflows).

## 29. Deployment Architecture

See `docs/architecture/deployment.md` (placeholder, Part 34; infra built in
Part 33 — Azure Container Apps + Bicep).

## 30. Observability & Logging

Structured logging via `@edubell/logging` (Pino-based), with mandatory
redaction of OTPs, tokens, API keys, passwords, full phone numbers, and
document contents at the transport level (spec §52) — see
`packages/logging/src/redaction.ts`. Correlation IDs (request/document/job/
event) are attached via `RequestContextInterceptor` and logger child
contexts (spec §53). Metrics/tracing built out in Part 30.

## 31. Data Retention Policy

See `docs/architecture/document-processing.md` (placeholder, Part 34).
Design intent (spec §35): temporary/original uploads and processing copies
are deleted after successful processing; a canonical compressed copy is
retained per a configurable policy; events are retained independently of
their source document.

## 32. Privacy & Consent

See `docs/architecture/security.md` (placeholder, Part 34; built out in
Part 28 — consent records, account/data deletion, PII/analytics separation).

## 33. Security Model

See `docs/security/security-model.md` (placeholder, Part 34; hardened in
Part 30).

## 34. Cost Optimization Strategy

Scale-to-zero compute (Azure Container Apps), asynchronous document
processing, OCR-first (AI only when needed), self-hosted OCR/malware
scanning (no per-call vendor cost), compressed canonical documents,
configurable retention/quotas, and a provider-abstraction layer that avoids
lock-in to any single paid vendor before the product needs it.

## 35. Scalability Strategy

MVP intentionally runs as 1 NestJS service + 1 Python worker + 1 Postgres +
1 object store + 1 queue (spec §66). Additional OCR workers, processing
queues, caching, or a dedicated analytics warehouse are explicit Phase 2+
extension points, not built prematurely.

## 36. Phase 2 Roadmap & Known Limitations

See `docs/product/roadmap-phase2.md` (placeholder, Part 34/35).

## 37. Build Roadmap & Current Status

This project is being built incrementally per an explicit 35-part roadmap
(schema → core CRUD → document pipeline → AI/OCR → notifications →
admin/analytics → hardening → CI/CD → deployment → docs). The full roadmap,
detailed Part 1 design, and flagged architectural decisions (D1–D9) live in
the approved build plan.

**Completed**: Part 1 — Monorepo & Infra Scaffold. Part 2 — Database Schema
& Migrations. Part 3 — Shared Packages: `@edubell/validation`,
`@edubell/config`, and `@edubell/api-client` now have real unit test
coverage (the academic-category gate, env fail-fast behavior, and the HTTP
client's error/auth handling), and `@edubell/ui` gained `Button`/`TextField`
primitives ahead of Part 11's auth screens (this state of the repo).

Part 4 — Provider Abstractions: the six Node-side provider interfaces
(`StorageProvider`, `QueueProvider`, `OTPProvider`, `WhatsAppProvider`,
`PushNotificationProvider`, `AIProvider`) each now have real unit tests for
their dev/mock implementation, a representative "fails loudly when
misconfigured" test for the credential-gated real-vendor stubs, and a
`ProvidersModule` DI-resolution test proving the `*_PROVIDER` env switches
correctly select between them (this state of the repo).

Part 5 — Auth Module: the full phone+OTP flow is real and verified
end-to-end against a live Postgres — OTP request/verify, account +
account_member auto-provisioning, JWT issuance/verification, a global
secure-by-default auth guard, and refresh tokens. `AUTH_MODE=auth0`
(the spec-mandated real path, using Resource-Owner-Password-Grant — see
`docs/architecture/security.md`) is code-complete but untested without a
live Auth0 tenant (this state of the repo).

Part 6 — Parents/Accounts Module: `GET /parents/me` and `PATCH /parents/me`
are now real — the first module built on top of Part 5's auth guard. Both
resolve the account exclusively from the server-verified token (never a
client-supplied id, Business Rule 14); the update path only ever writes
`displayName` (phone number/status/Auth0 identity are not client-settable),
and a `ParentProfileDto` keeps `auth0UserId` and other internal fields off
the wire (spec §51 — no raw entities in responses). Verified end-to-end
against a live Postgres: OTP login → GET/PATCH `/parents/me` →
unauthenticated request correctly rejected (401) → attempt to set a
disallowed field correctly rejected (400, global whitelist validation)
(this state of the repo).

Part 7 — Children Module: full CRUD, strictly scoped to the caller's own
`accountId` — a child belonging to another account is reported as 404, not
403, so a probing request can't even confirm the id exists. `remove()` is a
soft delete (`status=ARCHIVED` + `deletedAt`) rather than a hard delete,
since Child→Event is a required cascading FK (Business Rule 1) and a hard
delete would silently destroy that child's entire event history.

Part 8 — Schools Module: deliberately minimal shared reference data (spec
§14) — no search/verification/portal, not scoped to any account, and never
drives business logic elsewhere. Seeded with 5 illustrative schools
(`prisma/seed.ts`, already present from Part 2).

Part 9 & 10 — Events + Event History Modules (shipped together — Business
Rule 7 makes them inseparable in practice): the "Add Academic Event" manual
path sets the full provenance quartet itself
(`createdBy=PARENT, inputSource=MANUAL_ENTRY, origin=PARENT,
processingMethod=MANUAL`) — never from client input (Business Rule 12) —
and every create/update/delete calls `EventHistoryService.record()`,
writing one append-only row per changed field (a title+location edit
produces two history rows). Reassigning an event to a different child is
tracked as a distinct `CHILD_REASSIGN` change and requires the new child to
belong to the same account. Verified end-to-end against a live Postgres:
academic-category gate rejects `SPORTS`, field-level history is queryable
per event, soft-deleted events 404 on every read path (this state of the
repo).

Part 11 — Mobile: Auth screens: `AuthProvider` (`src/store/auth-context.tsx`)
persists session tokens in `expo-secure-store` (never plain storage — these
are bearer credentials, spec §52) and is the single source of truth every
screen reads via `useAuth()`. Splash/`(auth)`/`(app)` layouts all redirect
based on that one status, so a signed-out parent hitting any `(app)` route
directly bounces to login instead of seeing a 401 from its first API call.
Login collects a bare 10-digit Indian mobile number and converts it to
E.164; Settings gained a real profile view (`GET /parents/me`) and the
app's one logout button.

Part 12 — Mobile: Child Management & Add Child: the first real CRUD screen
— list (re-fetches on every focus), remove, and a create form. `schoolId`
is deliberately not collected yet (no school-picker UI exists — spec §14
already treats school data as optional and non-load-bearing).

Part 13 — Mobile: Dashboard/Calendar/Event List/Details (read side):
Dashboard surfaces the soonest few events across every child (`startDateTime
?? deadline`, events with neither sort last); Calendar groups events by
date as an agenda list (no native month-grid dependency in this MVP —
documented simplification); Event Details deliberately omits the
provenance quartet (spec §35: "Do not expose technical provenance fields
to parents").

Part 14 — Mobile: Add/Edit Academic Event: a shared `EventForm` component
(one place the constrained category picker lives, Business Rule 9) backs
both create and edit via a new `ChipSelect` UI primitive — no native
picker/date-picker dependency; date/time fields are plain text
(`YYYY-MM-DD[ HH:mm]`), a documented simplification pending a real date
picker. Verified via a full Metro bundle fetch confirming every new
screen's strings resolve through the whole workspace dependency graph
(this state of the repo).

Part 15 — Documents Module: Upload API: implements the
"Client → Upload API → Validation → Quarantine Storage" half of the spec
§20 pipeline. `DocumentValidationService` never trusts the client-supplied
MIME type or filename extension (spec §19) — a hand-rolled magic-byte
detector (`magic-byte-detector.ts`, deliberately not a third-party sniffing
library — see its doc comment for why) identifies the real file type from
its bytes; PDFs are page-counted via `pdf-lib` and images dimension-checked
via `image-size`, both against configurable limits. A file that fails any
check is rejected before it ever touches storage or the database. Re-uploads
of identical bytes from the same account are idempotent (returns the
existing document, writes to storage only once); different accounts never
dedupe against each other. On success, the file is written to quarantine
storage (keyed by content hash) and `document.scan.requested` is enqueued
for Part 18's malware scan to consume later. Verified end-to-end against a
live Postgres + local disk storage: a genuine PDF uploads and lands on
disk, a disguised executable is rejected with `Unrecognized or unsupported
file format`, and identical re-uploads return the same document id.

Part 16 — Mobile: Upload Document & Processing Status screens: three
capture paths (pick a file, take a photo, choose from gallery — covering
the "screenshot forwarded via WhatsApp" case, spec §1/§19) all funnel
through `uploadDocument()`, the one deliberate exception to "ApiClient is
the only way to talk to the API" (`src/api/upload-document.ts` — a raw
multipart/form-data `fetch`, since ApiClient is JSON-only by design). The
file itself is never inspected client-side; Part 15's
`DocumentValidationService` is the sole authority on whether it's
acceptable. Processing Status polls `GET /documents/:id` every 3s until a
terminal status, never holding an HTTP request open (spec §23) — this
environment has no Part 18+ consumer yet, so a real upload stays
`QUARANTINED` indefinitely, which the screen shows correctly as
"waiting for the security scan." Verified via typecheck and a full Metro
bundle fetch (this state of the repo).

Part 17 — Python Worker Skeleton & Queue Plumbing: `LocalInProcessQueueProvider`
and the worker's own `LocalQueueClient` are each purely in-process, so neither
could ever observe the other's messages — a new `QUEUE_PROVIDER=local-fs`
(`FileSystemQueueProvider` / `FileQueueClient`) backs the queue with a shared
directory (`LOCAL_QUEUE_ROOT`) instead, both sides reading/writing the same
`{id, body, attemptCount, enqueuedAt}` JSON envelope per message (write to a
`.tmp-` file, then atomic rename — a poller never observes a half-written
message), with a message dead-lettered into a `.failed/` sibling folder if
its handler throws (real retry/backoff is a Part 18+ concern). `scan_requested_handler`
now republishes `DOCUMENT_SCAN_COMPLETED` (still a no-op scan) and a new
`DocumentScanCompletionListener` in NestJS subscribes and logs receipt —
closing the full Node → Queue → Python → Queue → Node loop. `QUEUE_PROVIDER=local`
(pure in-process) stays the default for unit tests and single-process dev;
`local-fs` is opt-in for exercising the real round trip, and — like
`AUTH_MODE=local`/`OTP_PROVIDER=mock` — both dev queue modes are now rejected
by `env.schema.ts` if `NODE_ENV=production`. Verified live: API and worker
started with `QUEUE_PROVIDER=local-fs` pointed at the same absolute
`LOCAL_QUEUE_ROOT`, a real PDF uploaded via `POST /documents`, and the worker's
and API's logs both showing the completed round trip for that exact document id
(this state of the repo).

Part 18 — Malware Scan & Normalization: `scan_requested_handler` now downloads
the quarantined bytes, scans them with a real ClamAV daemon over the INSTREAM
protocol (`pipeline/malware_scan.py`), and — if clean — either normalizes an
image (HEIC/HEIF → JPEG, dimension cap, JPEG-quality recompression via
Pillow, `pipeline/normalize.py`) or passes a PDF through unchanged after
re-validating its page count (spec §22: "do not blindly recompress if it
damages readability"), uploading the result to a `processing/` storage key.
`DocumentScanCompletionListener` (a stub since Part 17) now does real work:
`QUARANTINED`/`SCANNING` → `READY_FOR_PROCESSING` → `PROCESSING` (clean, and
enqueues `DOCUMENT_PROCESS_REQUESTED`) or → `REJECTED`/`FAILED`, guarded by a
document-status check so a redelivered scan-completion message is a no-op
instead of double-applying. Verified live against the real `docker-compose`
ClamAV container: a clean PDF reaches `READY_FOR_PROCESSING`/`PROCESSING`,
and the standard EICAR antivirus test string is genuinely flagged as
infected (`tests/test_malware_scan.py`, skips gracefully if no ClamAV is
reachable) — HEIC conversion is code-complete but unverified in this sandbox
(no system `libheif` to build `pyheif` against; the Docker image installs it)
(this state of the repo).

Part 19 — OCR Integration (PaddleOCR): `PaddleOCRProvider` branches on mime
type — a PDF's *embedded* text layer is read directly via `pypdf` (no
rasterization dependency in this worker), yielding confidence 1.0 per page
with real text and 0.0 for a scanned page with none (correctly routing to
the vision fallback below); an image goes through real PaddleOCR inference.
`pipeline/extract.py` branches HIGH/LOW on `OCR_CONFIDENCE_THRESHOLD`
(spec §25 draws this branch but gives no number — 0.6 is this repo's own
default) and logs which path was taken. Verified via a real, dependency-free
test of the PDF branch (`test_paddle_ocr_provider_pdf.py`, hand-built valid
PDF bytes) and the branch-selection logic (`test_extract.py`) — the
PaddleOCR-inference branch itself is credential/dependency-gated like
`ClaudeProvider`/`CloudflareR2Provider` (paddleocr/paddlepaddle are heavy
optional deps, not installed in this sandbox) (this state of the repo).

Part 20 — AI Classification & Extraction: `ClaudeProvider` now makes a real,
forced-tool-use call (`tool_choice` pinned to `record_candidate_events`) so
the JSON schema is enforced at generation time rather than parsed from
prose (spec §57), reading a versioned system prompt from the new
`providers/ai/prompts.py` (`PROMPT_VERSION`, distinct from the existing
`AI_PROMPT_SCHEMA_VERSION`). On the vision-fallback path the *original*
document bytes (PDF or image) go to Claude directly — no local rasterization
needed, since Claude reads PDFs natively. Every response is re-validated
defensively (`providers/ai/schema.py`'s `validate_candidates`) so one
malformed candidate is dropped rather than losing the whole document's
results. A new `FixtureAIProvider` (mirrors `FixtureOCRProvider`) returns one
canned candidate event, letting a local run or CI exercise the full
extraction → business-rules → Event-creation path without a live Claude key.
Verified via unit tests (`test_ai_schema.py`) and, combined with Part 21/22
below, a genuine live run using `OCR_PROVIDER=fixture`/`AI_PROVIDER=fixture`
(this state of the repo).

Part 21 — Business Rules Engine & Confidence Scoring: new `BusinessRulesModule`
(`document-process-completion.listener.ts` → `BusinessRulesService`) is the
only place a worker-produced candidate becomes an `Event` row (Business Rule
5: AI is never the final authority). Child-matching (`child-matcher.ts`)
follows spec §31's priority order as far as the schema/stateless API allows —
explicit name mention, then an unambiguous grade mention, then "the
account's only child" as the practical stand-in for "parent's current child
context" — and never guesses across multiple children with no resolving
signal (§31: "Do NOT guess. Ask parent to select the child."), instead
skipping that candidate rather than assigning it wrong. Confidence scoring
(`confidence-scoring.ts`) combines OCR confidence, the AI's own per-event
confidence, child-match confidence, field completeness, and date validity
into one score (spec §32 names the three outcomes and says "combine multiple
signals" but gives no formula — an unweighted mean and two configurable cut
points, `CONFIDENCE_AUTO_ACCEPT_MIN`/`CONFIDENCE_REVIEW_MIN`, are this repo's
own defaults) routing to `AUTO_ACCEPT` (create, done), `REVIEW_REQUIRED`
(create, flagged), or `FAILED` (don't create at all). Events get the full
provenance quartet (`SYSTEM`/`DOCUMENT_UPLOAD`/`UNKNOWN`/`HYBRID` — HYBRID
because a deterministic rules layer independently gates every AI candidate)
and one `EventChangeHistory` `CREATE` row each. A real bug was caught by live
verification (not by inspection): a candidate with a start time but no end
time was defaulting `endDateTime` to that date's midnight, landing *before*
the same-day `startDateTime` — fixed to leave `endDateTime` null instead,
with a regression test.

Part 22 — Duplicate Detection & Idempotency: three layers, each already
partly present from earlier parts. (1) Document-level: `Document`'s
`@@unique([accountId, contentHash])` (Part 15) already makes a byte-identical
re-upload a no-op instead of re-entering the pipeline. (2) Job-level: a
`DocumentProcessingJob(documentId, stage="BUSINESS_RULES", status="COMPLETED")`
row is the actual idempotency key (spec §54) — checked first, before even
fetching the Document, so a redelivered `DOCUMENT_PROCESS_COMPLETED` message
is a pure no-op. (3) Event-level (defense in depth): before creating an
event, `BusinessRulesService` checks for an existing `Event` with the same
`sourceDocumentId`/`childId`/`title`. `DocumentScanCompletionListener` has
its own equivalent guard via `Document.status` (skips once the document has
already moved past the scan stage). Verified via unit tests covering a
redelivered completion message (creates zero additional events, one
`DocumentProcessingJob` row) and, live, a genuine end-to-end run: uploaded
PDF → real ClamAV scan → normalize passthrough → fixture OCR → fixture AI →
business rules → an `Event` actually created and visible via `GET /events`,
`Document.status` reaching `COMPLETED` (this state of the repo).

Part 23 — Mobile: Review Extracted Events screen: `GET /events` gained an
optional `sourceDocumentId` filter and a new `POST /events/:id/confirm`
(idempotent — flips a `REVIEW_REQUIRED` candidate to `AUTO_ACCEPT`, "parent
confirmation makes the event authoritative", spec §33) that also completes
the source document once its last pending candidate is confirmed or removed.
Found and fixed a real gap along the way: `UpdateEventDto` inherited
`CreateEventDto`'s `@IsAcademicEventType()` restriction to
`MANUAL_EVENT_CATEGORIES`, which would have rejected editing (or even just
re-saving) an AI-created event already in an extraction-only category like
`HOMEWORK` — Business Rule 6 says parents can edit system-generated events,
so `UpdateEventDto` now validates `eventType` against the full `EventType`
enum instead. The mobile screen (`review.tsx`, previously a Part-1
placeholder) shows every event from the document as an editable card
(`ReviewEventCard`) with Confirm/Edit/Remove — Edit reuses the existing Edit
Event screen (now also passing the full category set, not just the
manual-entry one), refetching on focus so a saved edit is reflected on
return. Verified via unit tests (idempotency, document-completion rollup,
cross-account rejection) and live against real Postgres (confirm, the
now-accepted `HOMEWORK` edit, and the query filter), plus a full Metro
bundle fetch confirming the new screen/component resolve through the
workspace graph (this state of the repo).

Parts 25-27 — Notification Preferences, Push Notification Delivery, WhatsApp
Weekly Summary (shipped together): a real `PreferencesModule`
(`GET`/`PATCH /notifications/preferences`, one `NotificationPreference` row
auto-provisioned per account/channel with sane defaults) replaces the Part-1
stub. `NotificationsService` registers two dynamic cron jobs at boot via
`SchedulerRegistry.addCronJob()` (env-configurable cron expressions, not the
`@Cron()` decorator, which needs a compile-time string): a reminder scan
(`REMINDER_SCAN_CRON`) that finds events starting within
`REMINDER_LEAD_TIME_HOURS` and sends a push notification exactly once per
event ever (one `NotificationJob` row is the idempotency key), and a Friday
weekly-summary job that builds a deterministic (non-AI, spec §42) message via
`buildWeeklySummaryMessage()` and sends it on **both WhatsApp and email**
per account, checked idempotent across both channels together over a
rolling 7-day window before sending either. This added a full `EmailProvider`
abstraction (`apps/api/src/providers/email/`) mirroring every other
provider: `ConsoleEmailProvider` (dev, logs instead of sending) and
`ConfigurableHttpEmailProvider` (credential-gated real-vendor stub), switched
via `EMAIL_PROVIDER=console|http`. `POST /notifications/device-token`
registers a push token; `POST /notifications/reminders/run-now` and the
existing `POST /notifications/weekly-summary/send-now` allow manual
triggering for testing. Mobile's `notifications/preferences.tsx` was
rewritten from a placeholder to real GET/PATCH wiring with optimistic
`Switch` toggles that revert on failure.

**Auth architecture change** (explicit user request, made after Part 27):
login became **dual-OTP** — signup now requires an email address alongside
the phone number (spec's Decision D1 phone-number-as-Auth0-identity is
unchanged; email is a required account attribute and a second verification
factor, not a second identity), and both a phone OTP *and* an email OTP must
independently verify before a session is issued. `OtpChallenge` was
generalized from a phone-only row to a generic `(identifier, channel)` row
(`OtpChannel: PHONE | EMAIL`), reusing the exact same bcrypt-hash/TTL/
attempt-lockout logic for both channels via one parameterized
`OtpChallengeService`; `POST /auth/otp/request` and `POST /auth/otp/verify`
both now require `phoneNumber` + `email` (and `phoneCode` + `emailCode` for
verify). Mobile's login/OTP-verify screens gained an email field and a
second code field accordingly. Email delivery uses the same
`ConsoleEmailProvider` built for Parts 25-27. Verified live against real
Postgres: a correct phone code paired with a deliberately wrong email code
correctly 401s with the same generic "Invalid or expired code" message
(doesn't reveal which factor failed), and a correct pair issues tokens with
the verified email attached to the new account.

Part 24 — Test Fixtures Library & AI/OCR Contract Tests: a new top-level
`/fixtures/ai-documents/` (14 golden JSON files + `manifest.json` + a
`README.md` explaining why the library lives outside both app trees) covers
exactly the 14 scenarios spec §58 names — school circular, exam timetable,
holiday circular, olympiad circular, competitive exam notice, assignment
notice, multi-event circular, poor-quality screenshot, irrelevant document,
ambiguous child, multilingual document, circular with multiple dates,
circular with bullet-point details, circular with tables. Each fixture is a
single source of truth consumed by **both** runtimes rather than
hand-maintaining two copies: it pairs an OCR text/confidence with a
schema-valid AI candidate-events block (the exact contract Claude is
required to produce) and the expected result of running that block through
`BusinessRulesService` (document status, events-created count, per-event
`confidenceOutcome`) against a given set of seeded children.
`apps/document-worker/tests/test_fixture_documents.py` contract-tests the
first half — every fixture's `ai` block round-trips unchanged through
`validate_candidates()`, and `extract_candidate_events()` takes the correct
HIGH/LOW OCR-confidence branch (spec §25) for each fixture's confidence
value — plus a regression test proving a corrupted golden event (a
required field stripped) is actually rejected, not silently kept.
`apps/api/src/business-rules/business-rules.fixtures.spec.ts`
contract-tests the second half, feeding each fixture through
`BusinessRulesService.handleProcessCompleted()` exactly as a real
`DOCUMENT_PROCESS_COMPLETED` queue message would arrive, and asserting the
resulting `Document.status`/created-`Event`s/`confidenceOutcome`s match.
Deliberately exercises every child-matching tier (explicit name, unique
grade, "only child on the account", and the "do not guess" ambiguous case),
both OCR-confidence branches, all three confidence outcomes plus `REJECTED`,
date-only/deadline-only/both-present/unparseable date shapes, multi-event
documents, and non-ASCII (Devanagari) content — entirely offline, no live
Claude/PaddleOCR/network calls. All 14 fixtures pass both suites unmodified
on first run (200 apps/api tests total, up from 185; 65 document-worker
tests total, up from 35 — this state of the repo).

Part 28 — Consent & Privacy Foundations: a new `ConsentModule`
(`GET /consent`, `POST /consent/grant`, `POST /consent/withdraw`) turns the
`ConsentRecord` table (already present since Part 2) into a real feature —
`consentType`/`version`/`purpose` are deliberately opaque, unvalidated-
against-a-fixed-list strings (spec §47: "flexible architecture so detailed
compliance requirements can be strengthened later" — this repo does not
invent the actual legal policy). Each `grant()` call creates a new
immutable record; `withdraw()` flips the most recent active record's
status to `WITHDRAWN` and stamps `withdrawnAt` rather than deleting it, so
re-granting later creates a fresh record instead of reviving history. A new
generic `AuditLogService` (`apps/api/src/audit/`) writes to the equally
pre-existing but previously-unused `AuditLog` table (spec §52-53) —
deliberately best-effort (a failed audit write is logged and swallowed,
never allowed to fail the operation it's auditing) — and now backs both
consent grant/withdraw and account deletion.

Account/data deletion architecture (spec §47) landed as
`DELETE /parents/me` → `ParentsService.deleteSelf()`: soft-deletes the
account (`status: DELETED`, `deletedAt` set — never a hard delete, same
rationale as every other soft-deleted model in this schema), cascades to
soft-delete every active child (new `ChildrenService.removeAllForAccount()`)
and every non-deleted document (new `DocumentsService.removeAllForAccount()`)
on the account, and writes one `ACCOUNT_DELETED` audit row recording how
many of each were archived. Events are deliberately left untouched, exactly
as removing a single child already leaves that child's events untouched.
This also turned out to be the account's entire session-revocation
mechanism for free: `JwtAuthGuard` already rejected any token whose account
has `deletedAt`/`status: DELETED` (existing Part 5 code, written for a
different reason), so a deleted account's existing bearer token 401s on the
very next request with no separate token-blacklist table needed. Mobile's
Settings screen gained a "Delete account" action (native `Alert.alert`
confirmation, no new UI dependency) that calls the endpoint, logs out
locally, and returns to the login screen.

Verified live against real Postgres: granted then withdrew a
`PRIVACY_POLICY` consent (withdrawing a second time correctly 404s, "no
active consent to withdraw"), added a child, deleted the account, and
confirmed via direct SQL that the account is `DELETED`, the child is
`ARCHIVED`, the consent record is `WITHDRAWN`, three audit rows exist in
order (`CONSENT_GRANTED`, `CONSENT_WITHDRAWN`, `ACCOUNT_DELETED` with
`{childrenArchived: 1, documentsArchived: 0}`), and the pre-deletion access
token now 401s with "Invalid session." on `GET /parents/me`. 217 apps/api
tests total (up from 200), full `pnpm -r build` clean, mobile Metro bundle
fetch clean (1061 modules) — this state of the repo.

Part 29 — Admin Module + Admin Web App: admin access is authorized
separately from parent access (spec §48, Decision D9) but deliberately
isn't a second login system — an admin signs in through the exact same
phone+email OTP (or Google) flow every parent uses; a new `AdminGuard`
(`apps/api/src/admin/guards/`), layered via `@UseGuards()` on top of the
global `JwtAuthGuard`, just checks the resolved session's email against a
comma-separated `ADMIN_ALLOWED_EMAILS` allowlist (unset/empty means
nobody, never everybody). `JwtAuthGuard` now attaches `email` to
`AccountContext` to make this possible. `AdminController`
(`GET /admin/dashboard`) and `AnalyticsController`
(`GET /analytics/aggregate`) both carry the guard.

`AnalyticsService` does the real aggregation work spec §44-45 calls for —
every field is a de-identified count, grouped at most by an enum value
(accounts/children by status, documents by `DocumentStatus`, events by
`EventType` and `ConfidenceOutcome`, notifications sent/failed in the last
7 days) — zero-filling every enum value rather than omitting empty
buckets. `AdminService.getDashboardMetrics()` is a thin wrapper over the
same `computeCurrentMetrics()` the daily cron snapshots into
`AnalyticsDailySnapshot` (upserted by date, so a redelivered/duplicate tick
updates today's row instead of duplicating it) — one aggregation
implementation backing both "right now" and "trend over time" so they can
never drift apart. `GET /analytics/aggregate?days=N` returns the live
snapshot plus up to N days of history.

`apps/admin` (Vite SPA, previously an empty shell) is now a real one-page
dashboard: email-only login (reuses the shared-OTP endpoints directly via
`@edubell/api-client`'s `ApiClient`), tiles for accounts/children/
notifications, breakdown tables for documents/events, and a short account-
growth trend table — no charting library added, matching this repo's
running "no unnecessary dependency" discipline. Hit and fixed a real
Vite-production-build-only interop issue along the way: Rollup's static
analysis can't prove a named export through `@edubell/api-client`'s
CommonJS `export * from "./client"` re-export (`tsc` and `vite dev` both
accept the named import; `vite build` alone rejects it) — worked around
with a namespace import in `apps/admin/src/api.ts` rather than changing
the shared package's build output (which every other consumer — Nest via
ts-jest, mobile via Metro — depends on staying CommonJS).

Verified live against real Postgres: a freshly-verified non-admin account
gets `403 {"message":"Admin access required."}` from both admin routes; an
account whose email was added to `ADMIN_ALLOWED_EMAILS` gets real,
non-zero counts back from both `/admin/dashboard` and
`/analytics/aggregate` reflecting the actual seeded/verified data from
this session (4 accounts, 1 deleted in the last 30 days, 1 archived
child); confirmed the admin SPA's dev server serves and its modules
resolve with no runtime import error. 241 apps/api tests (up from 227,
itself already reflecting main's newly-merged Google-auth/shared-OTP
rework — see below), full `pnpm -r build` clean including the admin
production bundle.

**Merged from `ritwik_dev`** (pulled in before this part started): the
phone+email dual-OTP flow built in an earlier session was reworked into a
**smart shared-OTP** login — a parent types only one identifier
(phone or email), `AuthService.resolveIdentifiers()` fills in the other
side for a returning account, and a single code is delivered via both
channels but either copy verifies (`OtpChallengeService.requestSharedChallenge`/
`verifySharedChallenge`) rather than requiring two independent codes.
Google Sign-In was also added (`AuthService.loginWithGoogle`/
`completeGoogleSignup`, via Auth0's Universal Login) as a second entry
point that still lands on the same account/token issuance path. Account.email
gained a real unique constraint. This section's Part 29 work (and
everything after it) was built against this merged shape, not the
dual-independent-OTP design described in the Parts 25-27 entry above,
which is now superseded.

Parts 30 & 31 — Security Hardening Pass + Automated Test Suite Completion
(combined — hardening work is exactly what the new e2e suite exists to
prove): main.ts's global security setup (helmet, CORS, versioning,
ValidationPipe, HttpExceptionFilter) was extracted into a shared
`configureApp()` (`apps/api/src/bootstrap.ts`) so the e2e test harness boots
an app with identical production security posture rather than a hand-copied
approximation. Hardening changes: (1) `/auth/otp/request` and
`/auth/otp/verify` — the only unauthenticated routes that dispatch a real
SMS/email per call — now carry tight per-route `@Throttle()` limits (3/min,
10/min) on top of the app-wide default, distinct from `OTP_MAX_ATTEMPTS`
(guards *guessing* a code; this guards *requesting/attempting* too many).
(2) CORS is now configurable via `CORS_ALLOWED_ORIGINS`, required in
production (new `env.schema.ts` superRefine check) — dev/test still reflects
any origin for Expo Go/the admin SPA's unpredictable local ports. (3) A real
authorization re-audit (grepping every controller for `@Public()`/
`@CurrentAccount()`/`@UseGuards()` coverage) found one genuine gap:
`POST /schools` had no guard beyond the global session check, letting any
signed-in parent write to the shared schools reference table — fixed with
the same `AdminGuard` already built for Part 29 (`GET /schools` stays open
to any parent; it's non-PII shared reference data with no "owner" to scope
by). (4) `pnpm audit` found 50 vulnerabilities, all transitive; the one
independently-fixable case (`multer`'s DoS advisory, pulled in via
`@nestjs/platform-express`) was resolved by bumping that package within its
already-declared `^10.4.4` semver range (`10.4.22`, resolving `multer` 1.x
→ 2.0.2) — verified via the full upload flow still passing — down to 47,
all now genuinely transitive-and-unfixable-without-a-framework-major-bump
(NestJS's own pinned express/body-parser/qs versions, bcrypt's build-time
node-pre-gyp installer, Expo/React Native's dependency tree). (5) Added the
missing `http-exception.filter.spec.ts` (never leaks a raw error's
message/stack, only a generic one).

The bigger piece: a genuine **e2e test suite** (`apps/api/test/`,
supertest + a real docker-compose Postgres — see this file's own "Tests"
section for the full rationale) covering all 19 spec §61 critical flows as
one coherent parent journey — registration/OTP through admin access —
rather than 19 isolated tests each re-paying setup cost. Simulates the
Python worker's queue callbacks by publishing directly onto the injected
`QueueProvider` (exact same `DOCUMENT_SCAN_COMPLETED`/
`DOCUMENT_PROCESS_COMPLETED` message contract Decision D4 already defines),
since Jest only drives the Node side. Caught and fixed two real test-design
bugs along the way, both left in this note since they're easy to
reintroduce: two PDFs built with identical bytes silently collapsed into
one Document via the (correct, working) content-hash dedup feature —
fixed by giving the PDF fixture builder a unique title per call; and the
new tight OTP-request throttle was itself hit by the test suite's own
multi-account setup — fixed by not re-requesting a code the suite had
already captured. 245 apps/api unit tests (up from 241 — the new
`http-exception.filter.spec.ts`) plus a new 24-test e2e suite, full
`pnpm -r build` clean, `test:e2e` wired into `turbo.json` (uncached —
needs live Postgres) ready for Part 32's CI to actually run it.

Part 32 — CI/CD Pipelines: two GitHub Actions workflows.
`.github/workflows/pr-checks.yml` runs on every PR into `main` as five
parallel jobs matching spec §60 exactly — lint+typecheck+build,
`pnpm test` (every FakePrismaService-backed/Vitest unit suite, no live DB),
`pytest` for the Python worker, `test:e2e` (Part 31's suite, against a real
Postgres **service container** — CI gets the same "no live DB needed
locally beyond Docker Compose" property spec §62 asks for, just via GitHub's
service-container equivalent), and a security-scan job (`gitleaks` for
secrets, `pnpm audit --prod` for dependencies — informational for now per
Part 30's findings, not yet a hard gate). `.github/workflows/deploy.yml`
builds and pushes both Docker images on every merge to `main`, then deploys
to `staging` automatically and `production` behind a GitHub Environment's
manual-approval gate — `environment: production` in the job is what wires
that up; each environment's `secrets.*` resolve independently, so
staging/production credentials are never in scope together (spec §60:
"never mix credentials"). Both workflow files are YAML-valid (parsed and
job-graph-verified locally); the underlying commands each step runs were
already independently verified live in Parts 30/31 (`pnpm test`,
`pnpm --filter api test:e2e`, `pnpm lint`/`typecheck`/`build`) — the
workflows themselves haven't been run against real GitHub Actions
infrastructure in this session.

**Part 33 (Deployment to Azure) and Part 35 (MVP Hardening / Launch
Readiness Review) were explicitly skipped at the user's direction** (deploy
work and final launch review deferred) — continuing straight to Part 34.
Draft, **unverified** artifacts from before that instruction are left in
place rather than discarded, since they're a reasonable starting point
whenever Part 33 is picked back up: `apps/api/Dockerfile` (multi-stage,
`pnpm deploy`-based) builds successfully through its own second-to-last
step but has a known-broken final step (`prisma generate` against the
pruned `pnpm deploy` output can't resolve `@prisma/client` from
`node_modules/@edubell/database`, despite the package genuinely being
present — a real, not-yet-solved pnpm-virtual-store/Prisma CLI resolution
quirk); `infrastructure/azure/{main,acr}.bicep` and the two
`.bicepparam` files were written but never syntax-checked (`az`/`bicep`
CLI unavailable in this environment) or deployed. `deploy.yml` references
both, so it is equally unverified end-to-end, even though it's itself
valid YAML.

**Next**: Part 34 — Documentation & README Finalization.
