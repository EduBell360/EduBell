# EduBell — Parent Academic Event Assistant (India)

EduBell turns Indian parents' school and academic communications — circulars,
PDFs, WhatsApp documents, screenshots — into organized, actionable events for
their children. It is a **parent-focused** academic event manager, not a
school management system or a generic family calendar.

> **Status**: Parts 1–32 and 34 of the 35-part build plan are complete —
> every feature module, the mobile app, the admin dashboard, the document
> pipeline, hardening, the automated test suite, and CI are real and
> verified. Part 33 (Azure deployment), originally deferred, has since been
> picked back up and is now **live in staging** — real Azure Container Apps
> running the API and worker, Postgres via Supabase (also backing the
> production queue as of a 2026-09-23 cost-reduction cutover — see §37),
> Cloudflare R2 object storage, Claude (Anthropic API), Key Vault-backed secrets,
> GitHub Container Registry, and a working CI/CD pipeline — with production
> cutover blocked on a single
> external step (a production Supabase project). Part 35 (final
> launch-readiness review) remains deferred. See
> [Build Roadmap](#37-build-roadmap--current-status) for exactly what that
> means today. The authoritative implementation plan lives at
> `~/.claude/plans/below-is-the-prompt-distributed-firefly.md` for this
> project; the separate Azure deployment plan lives at
> `~/.claude/plans/atomic-riding-turing.md`.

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
    - [15a. Admin Console Architecture](#15a-admin-console-architecture)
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
Full detail: `docs/product/product-overview.md`.

## 2. Goals & Non-Goals

**Goal**: make Indian parents' academic planning easier by automatically
turning school/academic communications into organized, actionable events.
**Non-goals**: this is not a school management system, not a generic family
calendar, and does not require a school type (CBSE/ICSE/State/International)
for core functionality.

## 3. MVP Scope

See `docs/product/mvp-scope.md` and the full roadmap in
[§37](#37-build-roadmap--current-status).

## 4. Out of Scope (Phase 2+)

WhatsApp document forwarding/ingestion, email ingestion, Google/Apple/Outlook
Calendar sync, multilingual UI, multi-parent/guardian accounts UI, school
discovery/integrations, AI learning from corrections, personalized
insights/recommendations, analytics warehouse, additional OCR/AI providers.
Designed for (extension points exist) but deliberately not built in MVP.

## 5. Architecture Overview

One NestJS monolith (`apps/api`, 15 feature modules) plus one genuinely
separate deployable, the Python document-processing worker — connected only
via a queue and object storage, never a shared database connection
(Decision D4). The mobile app and the admin SPA are two *separate*
deployables too (Decision D9: admin auth/role logic must never ship inside
the public app-store binary) — as of 2026-08-24 the admin SPA also lives in
its own repo, [EduBell-Admin](https://github.com/vidhi1210/EduBell-Admin),
so it can be versioned/deployed independently of this monorepo; see §15 for
what that repo vendors from here. Every external dependency (storage, queue,
OTP/email/WhatsApp/push delivery, AI, billing-shaped future needs) sits
behind a small provider interface with a working dev/mock implementation
and a credential-gated real-vendor one, selected at runtime by a `*_PROVIDER`
env var — see `apps/api/src/providers/` and Decision-series D1–D9 in the
build plan. Full detail, request-lifecycle walkthrough, and deployment
topology: `docs/architecture/architecture-overview.md`.

## 6. High-Level Architecture Diagram

```mermaid
flowchart TD
    Mobile["Mobile App (Expo)"] -->|phone+email OTP / Google| API["NestJS API (/api/v1)"]
    Admin["Admin SPA (Vite, separate repo: EduBell-Admin)"] -->|same OTP/Google login,\nAdminGuard email allowlist| API
    API --> Auth0["Auth0 (session tokens)"]
    API --> DB[("Postgres — Supabase in prod")]
    API --> Storage[("Object storage — R2 in prod")]
    API --> Queue["Queue — Postgres-backed in prod"]
    Queue --> Worker["Python Document-Processing Worker"]
    Worker --> Storage
    Worker --> ClamAV["ClamAV (malware scan)"]
    Worker --> OCR["PaddleOCR"]
    Worker --> AI["Claude (extraction)"]
    Worker -->|DOCUMENT_PROCESS_COMPLETED| Queue
    API --> Notif["NotificationsService"]
    Notif --> Push["Push (FCM/APNs)"]
    Notif --> WhatsApp["WhatsApp"]
    Notif --> Email["Email"]
```

## 7. Document Processing Architecture

```mermaid
sequenceDiagram
    participant Parent
    participant API
    participant Storage
    participant Queue
    participant Worker as Python Worker
    participant ClamAV
    participant AI as Claude/OCR

    Parent->>API: POST /documents (multipart)
    API->>API: DocumentValidationService (size, magic bytes,\nextension, page count/dimensions)
    API->>Storage: write to quarantine/
    API->>Queue: enqueue DOCUMENT_SCAN_REQUESTED
    API-->>Parent: 201 {status: SCANNING}

    Queue->>Worker: DOCUMENT_SCAN_REQUESTED
    Worker->>ClamAV: INSTREAM scan
    Worker->>Storage: normalize + move to processing/ (if clean)
    Worker->>Queue: enqueue DOCUMENT_SCAN_COMPLETED

    Queue->>API: DOCUMENT_SCAN_COMPLETED
    API->>API: DocumentScanCompletionListener: READY_FOR_PROCESSING -> PROCESSING
    API->>Queue: enqueue DOCUMENT_PROCESS_REQUESTED

    Queue->>Worker: DOCUMENT_PROCESS_REQUESTED
    Worker->>AI: OCR (HIGH conf: text-only; LOW conf: vision fallback)
    Worker->>AI: classify + extract candidate events (schema-validated)
    Worker->>Queue: enqueue DOCUMENT_PROCESS_COMPLETED {candidates}

    Queue->>API: DOCUMENT_PROCESS_COMPLETED
    API->>API: BusinessRulesService: child-match, confidence-score,\nAUTO_ACCEPT / REVIEW_REQUIRED / FAILED per candidate
    API->>API: Document -> COMPLETED / REVIEW_REQUIRED / REJECTED
```

The worker never touches Postgres (Decision D4) — every state transition
above happens in `apps/api`, driven only by queue messages whose payload
shape is the entire cross-runtime contract. Full detail (state machine,
idempotency keys, retry/failure handling, duplicate-upload dedup):
`docs/architecture/document-processing.md`.

## 8. Auth Flow

Full sequence diagram and the Auth0 Resource-Owner-Password-Grant mechanism
are in `docs/architecture/security.md`. Summary of the current (post
`ritwik_dev` merge) design: a parent types **one** identifier — phone or
email — and `AuthService.resolveIdentifiers()` fills in the other side for
a returning account; `OtpChallengeService.requestSharedChallenge()`
generates a single code and delivers it via **both** SMS and email, and
either channel's copy verifies it (`verifySharedChallenge()`). A brand-new
account still needs both identifiers eventually (`NEEDS_SECOND_IDENTIFIER`
tells the login screen which one to ask for). "Continue with Google" is a
second, independent entry point (`loginWithGoogle`/`completeGoogleSignup`,
via Auth0's Universal Login) that still lands on the exact same
account/token-issuance path — a never-seen Google email still needs a phone
number added (Decision D1: phone stays Auth0's identity key) before an
Account is created. Auth0 (via `AuthTokenService`) is the sole session-token
issuer/verifier either way. `AUTH_MODE=local` (dev default) signs its own
HS256 tokens so the whole flow works with zero Auth0 setup — the env schema
refuses to boot with `AUTH_MODE=local` (or `OTP_PROVIDER=mock`,
`QUEUE_PROVIDER=local`, or `CORS_ALLOWED_ORIGINS` unset) in
`NODE_ENV=production`. Admin access (Part 29) rides this exact same login —
`AdminGuard` just checks the resolved session's email against
`ADMIN_ALLOWED_EMAILS`; there is no second login system for admins.

## 9. Notification Flow

Three independent triggers, one shared per-channel delivery path
(`NotificationsService`, `apps/api/src/notifications/`):

```mermaid
flowchart LR
    ReminderCron["Cron: REMINDER_SCAN_CRON\n(every 15 min, configurable)"] --> FindDue["Find events starting\nwithin REMINDER_LEAD_TIME_HOURS"]
    FindDue --> OneJobEver{"NotificationJob\nalready exists\nfor this event?"}
    OneJobEver -->|no| SendPush["PushProvider.send()"]
    OneJobEver -->|yes| SkipPush["skip (idempotent)"]

    SummaryCron["Cron: WHATSAPP_WEEKLY_SUMMARY_CRON\n(Friday night, configurable)"] --> BuildMsg["buildWeeklySummaryMessage()\n(pure, deterministic, never AI)"]
    BuildMsg --> WindowCheck{"already sent\nthis 7-day window?"}
    WindowCheck -->|no| SendBoth["send via WhatsApp AND Email"]
    WindowCheck -->|yes| SkipSummary["skip (idempotent)"]

    Preferences["NotificationPreference\n(per account/channel)"] -.gates.-> SendPush
    Preferences -.gates.-> SendBoth
```

Every send (or skipped-as-duplicate decision) is recorded as a
`NotificationJob` row — this is both the audit trail and the idempotency
key. Manual trigger endpoints (`POST /notifications/reminders/run-now`,
`POST /notifications/weekly-summary/send-now`) exist for on-demand delivery
and testing without waiting for a cron tick. Full detail:
`docs/architecture/notifications.md`.

## 10. Analytics Flow

`AnalyticsService.computeCurrentMetrics()` is the single source of truth
for every number the admin dashboard shows — de-identified counts only
(accounts/children by status, documents by `DocumentStatus`, events by
`EventType`/`ConfidenceOutcome`, notifications sent/failed in the last 7
days), zero-filling every enum bucket rather than omitting empty ones. A
daily cron (`ANALYTICS_SNAPSHOT_CRON`) calls the same method and
upserts the result into `AnalyticsDailySnapshot` (one row per calendar
day) so `GET /analytics/aggregate?days=N` can show a trend, not just a
live snapshot — one aggregation implementation backing both "right now"
and "over time" so they can never drift apart. Gated by `AdminGuard`
(§8) — never a second analytics-specific auth path. Full detail:
`docs/architecture/analytics.md`.

## 11. Database ER Diagram

See `docs/database/erd.md` for the full Mermaid ER diagram (Part 2).

## 12. Data Flow Overview

Upload → validate → quarantine → scan → normalize → OCR → classify → detect
events → extract fields → child-match → confidence-score → auto-accept or
human review → persisted Event, always traceable back to its source document
and page. Manual entries skip the document pipeline entirely but still flow
through the same deterministic academic-category gate and event model.

## 13. Technology Stack

| Layer | Choice | Status |
|---|---|---|
| Mobile | React Native + TypeScript, Expo (managed), Expo Router | Built, verified via Metro bundle fetch every part; first build submitted to TestFlight (EAS project `@edubell360/edubell`) 2026-09-10 |
| Backend | Node.js + NestJS + TypeScript | Built, verified live against real Postgres throughout |
| Admin | Vite + React SPA (separate app, Decision D9) | Built, verified; extracted to its own repo ([EduBell-Admin](https://github.com/vidhi1210/EduBell-Admin)) 2026-08-24 |
| Database | PostgreSQL — Supabase in production, self-hosted Docker locally/in tests | Real (local); Supabase staging project live and verified, production project not yet created |
| Object storage | Cloudflare R2 in production (cost-reduction cutover off Azure Blob Storage, 2026-09-23 — see §37), local disk in dev/tests | `LocalDiskStorageProvider` real; `CloudflareR2Provider` real and live in staging (existing documents migrated) |
| Compute | Azure Container Apps, images from GitHub Container Registry (cost-reduction cutover off Azure Container Registry, 2026-09-23) | Live in staging (Part 33); production blocked only on its own Supabase project |
| Document processing | Separate Python worker, Dockerized | Built, verified live (local and Azure staging) |
| Queue | Postgres-backed (cost-reduction cutover off Azure Service Bus, 2026-09-23 — see §37), in-process/filesystem locally | `PostgresQueueProvider`/`HttpPollingQueueClient` real and live in staging (both TS and Python sides) |
| Auth | Auth0 (RS256) in production, HS256 dev signer locally | Dev signer real and what every test runs against; Auth0 path code-complete, untested against a live tenant |
| AI | Claude, behind an `AIProvider` abstraction (Node + Python) | `NullAIProvider`/`FixtureAIProvider` real; `ClaudeProvider` code-complete, credential-gated |
| OCR | PaddleOCR (self-hosted), vision-LLM fallback | `FixtureOCRProvider` real; `PaddleOCRProvider`'s PDF-text-layer path real, image-inference path credential/dependency-gated |
| Notifications | Push (FCM/APNs) + WhatsApp + Email, all behind provider abstractions | Console/mock providers real; real vendors code-complete, credential-gated |
| Malware scan | ClamAV (self-hosted) | Real, running via docker-compose, exercised live |
| Monorepo tooling | pnpm workspaces + Turborepo | Real |
| ORM | Prisma | Real |
| IaC | Bicep | Written, never deployed or even syntax-checked (no `az`/`bicep` CLI in this build environment) |
| CI | GitHub Actions | Two workflows written and YAML-validated; never run against real GitHub Actions infrastructure |

"Credential-gated" means the class is fully implemented and unit-tested
against the real vendor SDK/API shape, but asserts required env vars at
construction and throws rather than silently no-opping if they're unset —
exactly the same pattern for every unfinished-by-design vendor integration
in this repo (see Decision D1-series). This is a deliberate, standing
project decision ("mock everything for now"), not unfinished work.

## 14. Technology Rationale

The full "Key Architectural Decisions" section of the build plan
(`~/.claude/plans/below-is-the-prompt-distributed-firefly.md`, Decisions
D1–D9) has the reasoning behind every non-spec-mandated choice. Summary:

- **D1 (Auth0 + custom OTP)**: the spec mandates both "use Auth0, no custom
  auth" and a swappable `OTPProvider` — satisfied by keeping OTP
  challenge/response entirely in-repo (`OtpChallengeService`) and using
  Auth0 purely as the session-token issuer once that verification succeeds.
- **D2 (Prisma over TypeORM)**: better migration ergonomics and ERD
  generation; keeps DB entities from ever leaking into HTTP responses.
- **D3 (self-hosted ClamAV)**: no third-party upload of private documents
  for malware scanning, no per-scan vendor cost.
- **D4 (worker has no DB access)**: the Python worker only ever touches
  storage, the queue, OCR, and Claude — every Event write happens in
  NestJS, which is what keeps "AI is never the final authority"
  structurally true rather than a convention someone could forget.
- **D5 (pnpm + Turborepo over Nx)**: right-sized for a 4-app/~7-package repo.
- **D6 (Expo Router)**: first-party for Expo managed, file-based routes map
  directly onto the 16-screen list.
- **D7 (hashed OTP in Postgres, no Redis)**: the spec's stack has no cache
  layer, and TTL+attempt-count fit naturally in a normal table.
- **D8 (Bicep over Terraform)**: Azure-native, no separate state file to
  manage/lock.
- **D9 (separate admin SPA)**: keeps admin auth/role logic out of the
  public app-store binary entirely, rather than a hidden mobile screen —
  taken further on 2026-08-24 by extracting it into its own repo,
  [EduBell-Admin](https://github.com/vidhi1210/EduBell-Admin), so it
  deploys and versions independently of this monorepo (it vendors local
  copies of `@edubell/api-client`/`@edubell/shared-types` rather than a
  workspace dependency — see that repo's README for the drift caveat).

## 15. Repository Structure

```text
apps/
  api/               NestJS API — 15 feature modules + provider abstraction layer
  document-worker/   Python OCR/AI processing worker (Dockerized)

packages/
  shared-types/      Cross-app TypeScript enums/models (hand-authored to mirror API DTOs)
  validation/        Shared class-validator rules (e.g. academic-category gate)
  config/            Typed, validated environment schema (fail-fast at boot)
  logging/           Structured logging with mandatory redaction rules
  database/          Prisma schema, migrations, seed script
```

The mobile app was moved to its own repo, [EduBell-Mobile](https://github.com/EduBell360/EduBell-Mobile), on
2026-12-19, with `packages/ui` and `packages/api-client`.

The admin dashboard (`apps/admin`, Vite + React SPA, aggregate metrics
only) was extracted to its own repo,
[EduBell-Admin](https://github.com/vidhi1210/EduBell-Admin), on
2026-08-24 (Decision D9) — it vendors local copies of
`packages/shared-types`/`packages/api-client` rather than depending on this
workspace. See that repo's README for build/deploy instructions and the
package-drift caveat.

infrastructure/
  azure/             Bicep IaC (Part 33) — deployed and live in staging
  database/ storage/ queues/   Reserved, currently empty (no infra-as-config
                     needed yet beyond the Bicep templates and docker-compose.yml)

docs/
  architecture/ database/ api/ ai/ security/ product/   Deep-dive docs (Part 34)

scripts/             Local dev / seeding helper scripts
```

The 15 `apps/api` feature modules: `auth`, `parents`, `children`, `schools`,
`documents`, `events`, `event-history`, `business-rules`, `notifications`,
`preferences`, `consent`, `audit`, `admin`, `analytics`, plus the
cross-cutting `providers` module.

## 15a. Admin Console Architecture

Part 29 originally shipped the admin backend as a single dashboard endpoint
(§37's Part 29 entry). It has since been substantially expanded into a full
10-module console — Dashboard, Users & Children, Events, Documents/Uploads,
AI Quality, Notifications, Analytics, Trust & Safety, Admin & Audit, and
Configuration — without changing the underlying architecture decisions
(Decision D9, spec §48) that shaped the original MVP: admin access still
rides the exact same phone+email OTP/Google login every parent uses,
authorized separately rather than through a second login system, and the
console frontend still lives entirely outside this monorepo, in
[EduBell-Admin](https://github.com/vidhi1210/EduBell-Admin) (§15). This
section documents the backend half of that expansion, which is authoritative
for the admin API surface; see that repo's own README for frontend
structure, build commands, and deployment.

**Tech stack — unchanged.** The backend stays exactly what §13 already
lists: NestJS + Prisma, one sibling module per admin area under
`apps/api/src/admin/`, no new framework or ORM. The frontend stays Vite +
React 18 with no router, state library, UI library, or charting dependency
added — table/`Bar`-style CSS-width primitives stand in for charts, matching
this repo's running "no unnecessary dependency" discipline (§13, §34).

**Folder structure** (`apps/api/src/admin/`, one subfolder per module, each
with its own `.controller.ts`/`.service.ts`/`dto/`):

```text
admin/
  admin.controller.ts / admin.service.ts   Dashboard + GET /admin/me (root module)
  admin-role-directory.service.ts          Cosmetic role-label lookup (see RBAC below)
  guards/admin.guard.ts                    The one authorization mechanism every submodule reuses
  common/pii-mask.util.ts                  maskPhone / maskEmail — the one place PII masking happens
  dto/pagination.dto.ts                    PaginationQueryDto + PaginatedDto() mixin, reused everywhere
  users/            Users & Children
  events/           Events
  documents/        Documents/Uploads
  ai-quality/       AI Quality
  notifications/    Notifications
  analytics/        Analytics
  trust-safety/     Trust & Safety
  audit/            Admin & Audit
  config/           Configuration
```

**Module responsibilities, routes, and backing services** — every controller
below carries its own explicit `@UseGuards(AdminGuard)` (never inherited)
and is registered under `/admin/**` (or, for Analytics, `/admin/analytics/**`
alongside the pre-existing `/analytics/aggregate`):

| Module | Controller | Service(s) | Routes |
|---|---|---|---|
| Dashboard | `admin.controller.ts` | `AdminService` | `GET /admin/dashboard`, `GET /admin/me` |
| Users & Children | `users/admin-users.controller.ts` | `AdminUsersService` | `GET /admin/users`, `GET /admin/users/:id`, `GET /admin/users/:id/children`, `GET /admin/users/:id/pii`, `POST /admin/users/:id/suspend`, `POST /admin/users/:id/reactivate` |
| Events | `events/admin-events.controller.ts` | `AdminEventsService` (+ `AdminEventHistoryService`, an unscoped sibling of the parent-scoped `EventHistoryService`) | `GET /admin/events`, `GET /admin/events/:id` |
| Documents/Uploads | `documents/admin-documents.controller.ts` | `AdminDocumentsService` | `GET /admin/documents`, `GET /admin/documents/review-queue`, `GET /admin/documents/:id`, `GET /admin/documents/:id/original` |
| AI Quality | `ai-quality/admin-ai-quality.controller.ts` | `AdminAiQualityService` | `GET /admin/ai-quality/{funnel,confidence-distribution,parent-correction-rate,failure-rates}` |
| Notifications | `notifications/admin-notifications.controller.ts` | `AdminNotificationsService` | `GET /admin/notifications/{metrics,jobs,preferences/aggregate}` |
| Analytics | `analytics/admin-analytics.controller.ts` | `AnalyticsService` (existing service, extended — no separate admin-analytics service file) | `GET /admin/analytics/{registrations,events-by-type,events-by-grade,usage-per-user,trends}` |
| Trust & Safety | `trust-safety/admin-trust-safety.controller.ts` | `AdminTrustSafetyService` (compositional — see below) | `GET /admin/trust-safety/{suspicious-uploads,rate-limit-events,suspended-accounts}`, `POST /admin/trust-safety/accounts/:id/{suspend,reactivate}` |
| Admin & Audit | `audit/admin-audit.controller.ts` | `AdminRoleDirectoryService.listAdmins()` + `AdminAuditLogReaderService` | `GET /admin/directory`, `GET /admin/audit-log` |
| Configuration | `config/admin-config.controller.ts` | `AdminConfigService` (over the pre-existing `SystemConfig` table) | `GET /admin/config`, `GET /admin/config/:key`, `PUT /admin/config/:key` |

One line per module: **Dashboard** shows live aggregate tiles plus the
caller's own identity/role. **Users & Children** lists/searches accounts
with masked PII by default, and is the one place suspend/reactivate
actually lives. **Events** browses any account's events (provenance
quartet, confidence, change history) with no ownership scoping, unlike the
parent-facing `EventsService`. **Documents/Uploads** browses uploads and the
stuck/failed review queue, and gates the original file behind a signed URL.
**AI Quality** reads pipeline-funnel, confidence-distribution, and
parent-correction-rate metrics off the per-stage `DocumentProcessingJob`
rows the pipeline now writes (see below). **Notifications** reads
delivery/failure metrics and preference aggregates, never a raw per-account
`payloadSnapshot`. **Analytics** is the fuller sibling of Dashboard — same
aggregate metrics plus events-by-grade and usage-per-user, and the
snapshot-backed trend history. **Trust & Safety** is explicitly
**compositional, not a new mechanism**: `AdminTrustSafetyService` has no
persistence or query logic of its own — `getSuspiciousUploads` delegates to
`AdminDocumentsService`, `getRateLimitEvents` delegates to
`AdminAuditLogReaderService` filtered to `action="RATE_LIMIT_EXCEEDED"`, and
`getSuspendedAccounts`/`suspendAccount`/`reactivateAccount` delegate to
`AdminUsersService` — re-exposed under `/admin/trust-safety` purely for
discoverability ("the natural place an admin looks for 'block this user'"),
not a second implementation. **Admin & Audit** lists allow-listed admins
and is the filterable, paginated viewer over every audited action any other
module produces. **Configuration** is a lightweight CRUD surface over the
previously-unused `SystemConfig` table; wiring real business-rule
thresholds (e.g. `confidence-scoring.ts`'s cut points) to actually read
from it is explicitly deferred, not part of this pass.

**API/data flow.** The admin console (the separate EduBell-Admin SPA) talks
to this backend exactly the way the mobile app talks to the parent-facing
API: JSON-only REST under `/admin/**` and `/analytics/**`, through NestJS
controllers → services → Prisma — there is no direct database access from
the frontend, and no admin entity is ever returned as a raw Prisma row
(the same "hand-authored response DTO" convention as every other module).
PII fields are masked by default on every list/detail response; reaching
raw PII or a document's original bytes requires calling a distinct,
separately-audited endpoint rather than a query parameter or flag on the
default read.

**RBAC model — stated plainly: this is not real role-based access
control.** `AdminGuard` (`admin/guards/admin.guard.ts`) is a flat email
allowlist — the caller's session email must appear in the comma-separated
`ADMIN_ALLOWED_EMAILS` env var, or the request gets the same 403 an
unauthenticated one would (never a distinguishing error, so a probing
request can't confirm an account exists). `AdminRoleDirectoryService`'s
`ADMIN_ROLE_LABELS` mapping (`"email1:Support,email2:Founder"`, same flat
format) is a purely cosmetic/audit-labeling layer on top of that — it shows
a role badge in the console UI and stamps `metadata.role` onto audit rows,
falling back to `"Admin"` for any allow-listed email with no explicit
label. **It enforces nothing**: every allow-listed admin can call every
admin endpoint regardless of role label, there is no per-module or
per-action permission check anywhere in this tree, and Trust & Safety's
suspend action is reachable by the exact same allowlist as Configuration's
system-config writes. This was a deliberate scope decision made explicitly
with the user before this expansion was built, not an oversight — and it's
the natural place a future real-RBAC pass would go if the admin team ever
grows past "everyone on the allowlist is equally trusted."

**Analytics approach.** `AnalyticsService.computeCurrentMetrics()` (§10)
remains the single live-aggregation source of truth, and the daily
`AnalyticsDailySnapshot` cron remains the read-model that turns it into
trend history — one aggregation implementation backing both "right now"
and "over time" so the two can never drift apart. This expansion folds
three new slices into that same read-model rather than forking a parallel
computation: an `aiQuality` block (per-stage funnel counts off
`DocumentProcessingJob`, plus an overall `parentCorrectionRate`), a
per-channel notification breakdown (`sent`/`failed`/`scheduled`/`skipped`
per `NotificationChannel`, via `groupBy`), and two genuinely new endpoints
that stay live-only rather than snapshotted — `computeEventsByGradeMetrics()`
(a raw `$queryRaw` grouped count joining `Child.grade`, chosen over pulling
every row into Node given the spec's "millions of users" scale target) and
`computeUsagePerUserMetrics()` (average, not median, documents/events per
account — deliberately an aggregate-only metric, never a per-account list,
so usage patterns can't be tied back to an individual account outside
Users & Children's own explicit flows). This is deliberately designed so
raw operational Prisma queries never become the long-term analytics path —
every number an admin screen shows either comes from this one aggregation
method or a bounded, explicitly-justified raw query — leaving a future move
to a real warehouse/BI tool a plausible next step rather than a rewrite,
without actually building that warehouse now (§34, §36).

**Security/PII approach.** `admin/common/pii-mask.util.ts`'s `maskPhone`/
`maskEmail` are pure, dependency-free functions that every masked admin DTO
field routes through, so there is exactly one place a masking bug could
exist; both are defensive about malformed/short input (mask-and-move-on,
never throw, so one bad row can't 500 an entire list screen). Reaching
unmasked PII or a document's original bytes is always a distinct, explicit
action, never a side effect of the default list/detail read, and always
separately audited before the sensitive data is returned (so a client
disconnecting mid-response still leaves a record that the reveal happened).
The generic, write-only `AuditLogService` (§28) is the single write path
for every sensitive or state-changing admin action across every module
above — the action-name strings actually written today are
`ADMIN_VIEWED_PII` (Users & Children's reveal endpoint),
`ADMIN_SUSPENDED_ACCOUNT`/`ADMIN_REACTIVATED_ACCOUNT` (before/after status
in `metadata`), `ADMIN_VIEWED_DOCUMENT_ORIGINAL` (Documents' signed-URL
endpoint), `ADMIN_UPDATED_SYSTEM_CONFIG` (before/after `value`), and
`RATE_LIMIT_EXCEEDED`. That last one is written by a new
`AuditedThrottlerGuard` (`common/guards/audited-throttler.guard.ts`), a
drop-in subclass of `@nestjs/throttler`'s `ThrottlerGuard` that overrides
only `throwThrottlingException()` to record the audit row before
delegating to the base class — swapped in for the global
`{provide: APP_GUARD, useClass: ThrottlerGuard}` in `app.module.ts`, so it
is the one piece of this expansion that touches every route in the API, not
just admin ones, though it changes no throttling *behavior*, only adds
visibility into when a limit actually trips. Routine, aggregate-only, or
cross-account browsing reads (Events, AI Quality, Notifications, Analytics,
and the list/detail routes of Users & Children and Documents) are
deliberately **not** audited, matching this repo's existing "audit
state-changes and sensitive reads, not routine GETs" convention (§28).

## 16. Database Architecture

PostgreSQL — Supabase in production (spec §49), a self-hosted Docker
container in local dev/CI/tests, Prisma-managed either way
(`packages/database/prisma/schema.prisma`). 15 tables covering accounts,
children, schools, documents/processing jobs, events/change history, OTP
challenges, notification preferences/jobs, consent records, audit logs,
system config, and analytics snapshots. Full reference:
`docs/database/database-schema.md`; diagram: `docs/database/erd.md`. Every
event's `childId` FK is `NOT NULL` and cascades from `children` — Business
Rule 1 ("every event belongs to exactly one child") is enforced at the
database level, not just in application code.

## 17. Storage Architecture

`StorageProvider` interface (`apps/api/src/providers/storage/`) with
`LocalDiskStorageProvider` (dev/test, real, resolved relative to
`process.cwd()`) and `CloudflareR2Provider` (production, code-complete,
credential-gated). Logical prefixes: `quarantine/`, `processing/`,
`canonical/`. All documents are private; access only via short-lived
signed URLs.

## 18. Queue Architecture

`QueueProvider` interface (`apps/api/src/providers/queue/`) with three
implementations: `LocalInProcessQueueProvider` (default dev, in-process,
async via `setImmediate` — also what the e2e suite publishes directly onto
to simulate the worker's callbacks), `FileSystemQueueProvider` (a real
cross-**process** dev queue, proving the genuine Node↔Python round trip
without needing any cloud queue), and `PostgresQueueProvider` (production,
real, backed by this app's own Postgres — a 2026-09-23 cost-reduction
cutover off Azure Service Bus; see §37). Four-topic pipeline:
`document.scan.requested` → `document.scan.completed` →
`document.process.requested` → `document.process.completed` (Decision D4 —
the worker never touches Postgres directly; §7 has the full sequence).

## 19. AI Architecture

`AIProvider` interfaces exist on both sides for two genuinely different
jobs: the Python worker's is the heavy OCR-text-to-structured-candidates
pipeline (`ClaudeProvider`/`FixtureAIProvider`/`NullAIProvider`); the
Node side's is a narrower ambiguous-manual-entry classification path. AI
produces schema-validated candidates only — it never determines final
database state (spec §27, Business Rule 5); `BusinessRulesService` is the
one place a candidate becomes an `Event` row, after independently
re-checking child assignment, event type, and confidence. Full detail:
`docs/architecture/ai-architecture.md`.

## 20. OCR Architecture

`OCRProvider` interface, Python-worker-side only: `PaddleOCRProvider`
(text-layer extraction via `pypdf` is real and tested without needing the
paddleocr package installed at all; image inference via real PaddleOCR is
dependency-gated, same spirit as `ClaudeProvider`) and `FixtureOCRProvider`
(deterministic, used by every CI-safe test). OCR-first; vision-LLM fallback
only below `OCR_CONFIDENCE_THRESHOLD` (spec §25 — "do not use a vision LLM
for every uploaded document").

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
`EMAIL_PROVIDER=console`, `PUSH_PROVIDER=console`, `AUTH_MODE=local`,
`AI_PROVIDER`/`OCR_PROVIDER` defaulting to the real vendors but swappable to
`null`/`fixture`) so the whole stack runs with **no vendor accounts at
all** — a real Auth0 tenant and Claude API key are only needed to exercise
those two specific real-vendor code paths, never to run the app itself.

## 23. Running Database Migrations

```bash
pnpm prisma:migrate     # apply migrations to your local dev DB
pnpm prisma:studio      # browse data
pnpm prisma:seed        # loads reference data (a handful of illustrative schools/boards)
```

## 24. Running the Mobile App

The app lives in [EduBell-Mobile](https://github.com/EduBell360/EduBell-Mobile); see its README.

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

For the worker to actually see messages the API publishes, both processes
need `QUEUE_PROVIDER` set to the same real cross-process option —
`local-fs` (a filesystem-backed dev queue, no cloud account needed,
proves the genuine round trip) or `postgres` in staging/production.
The API's own default (`QUEUE_PROVIDER=local`) is in-process only and
invisible to a separately-running worker.

## 27. Running Tests

```bash
pnpm test                                  # all TS unit tests via Turborepo
pnpm --filter @edubell/api test            # API unit tests only
cd apps/document-worker && pytest          # worker unit tests
```

TypeScript coverage: `@edubell/validation` (academic-event-category gate,
phone-number/email validators), `@edubell/config` (env schema fail-fast
behavior, including every production-only guard rail), `@edubell/logging`
(mandatory OTP/phone redaction), `@edubell/api-client` (auth header
attachment, error handling), and `apps/api` — 245 unit tests
(FakePrismaService-backed, no live DB) covering every service/guard/
provider across all 15 feature modules. Python coverage: 65 tests
(63 real + 2 dependency-gated skips for real-PaddleOCR-only paths) across
providers, pipeline stages, and handlers.

```bash
pnpm --filter api test:e2e                 # real HTTP round trips against real Postgres
```

`apps/api/test/critical-flows.e2e-spec.ts` (Part 31) covers all 19 spec §61
critical flows — registration/OTP through admin access — as one coherent
parent journey against a real (docker-compose) Postgres, simulating the
Python worker's queue callbacks directly rather than running the worker
process. See §7 for why that's a legitimate substitute, and CLAUDE.md for
the full rationale.

## 28. CI/CD Pipeline

Two GitHub Actions workflows (Part 32), YAML-valid and job-graph-verified
locally but never run against real GitHub Actions infrastructure in this
build: `.github/workflows/pr-checks.yml` (five parallel jobs on every PR —
lint+typecheck+build, unit tests, Python worker tests, the e2e suite
against a Postgres service container, and a security-scan job combining
`gitleaks` and `pnpm audit`) and `.github/workflows/deploy.yml` (builds and
pushes both Docker images on merge to `main`, deploys to `staging`
automatically and to `production` behind a GitHub Environment's
manual-approval gate). See `docs/architecture/deployment.md`.

## 29. Deployment Architecture

**Live in staging on Azure Container Apps** (Consumption plan, scale-to-zero
capable) as of Part 33's real execution — see
`~/.claude/plans/atomic-riding-turing.md` for the full phase-by-phase record.
`apps/api/Dockerfile`'s earlier `prisma generate` bug (a pnpm virtual-store
path issue, not a Prisma/CLI resolution quirk as originally suspected) is
fixed. `infrastructure/azure/{main,acr}.bicep` is deployed for real: one
shared Container Apps Environment (a subscription-level cap of 1 per region
made a second, production-only environment impossible — production reuses
staging's), Container Apps for the API and worker (user-assigned managed
identity, not system-assigned — a system-assigned identity's Key Vault
access deadlocks on a resource's very first deploy, see the Bicep's
`appIdentity` comment), an Azure Service Bus namespace with the four
pipeline queues, Azure Blob Storage (one Storage Account + private
container per environment), Key Vault for every
app-runtime secret, and Log Analytics. **Staging verified live**:
`/api/docs` returns 200, a protected route correctly 401s, and a real
`POST /auth/otp/request` against a genuinely empty Supabase database
returned the correct business-logic response. **Production still blocked**
on one external step — no production Supabase project exists yet, so
`DATABASE_URL` was never set for that GitHub Environment. Full topology
(now describing the live, verified system) in
`docs/architecture/deployment.md`.

## 30. Observability & Logging

Structured logging via `@edubell/logging` (Pino-based), with mandatory
redaction of OTPs, tokens, API keys, passwords, full phone numbers, and
document contents at the transport level (spec §52) — see
`packages/logging/src/redaction.ts`. Correlation IDs (request/document/job/
event) are attached via `RequestContextInterceptor` and logger child
contexts (spec §53). No metrics/tracing backend (Application Insights,
etc.) is wired up — Azure Container Apps' built-in Log Analytics
integration (see the Bicep in §29) is the only observability surface
designed for; it's live in staging (`az monitor log-analytics query`
against `ContainerAppSystemLogs_CL`/`ContainerAppConsoleLogs_CL` was used
repeatedly during Part 33's real deploy debugging) but no dashboards or
alerting are built on top of it yet.

## 31. Data Retention Policy

Design intent (spec §35), enforced today: soft-delete (`deletedAt`) rather
than hard-delete on `Account`/`Child`/`Document`/`Event` — a removed
child's or deleted account's event history is never destroyed (§7's
pipeline diagram, `docs/architecture/document-processing.md`, and
`docs/database/database-schema.md`'s "soft-delete" convention section have
the full reasoning). Not yet implemented: an automated job that actually
purges quarantine/processing storage objects after a retention window, or
that hard-deletes soft-deleted rows past a compliance-driven age — both
are explicit Phase 2 items (§36), not silently dropped scope.

## 32. Privacy & Consent

Built out in Part 28 — see `docs/architecture/security.md` and
`docs/security/security-model.md`. `ConsentModule`
(`GET/POST /consent/*`) tracks consent as opaque, caller-defined
`(consentType, version, purpose, status, grantedAt, withdrawnAt)` records
per spec §47 — this repo implements the technical foundation only, never
inventing actual legal policy text. `DELETE /parents/me`
(`ParentsService.deleteSelf`) implements account/data deletion: soft-deletes
the account plus every child and document, leaves event history untouched
(mirroring single-child removal), and — because `JwtAuthGuard` already
rejects any token whose account is deleted — doubles as complete session
revocation with no separate token-blacklist table needed.

## 33. Security Model

Full detail: `docs/security/security-model.md` and
`docs/architecture/security.md`. Summary of what's actually in place:
helmet + configurable CORS (open in dev, an explicit allowlist required in
production) + global `ValidationPipe({whitelist, forbidNonWhitelisted})` +
a global `HttpExceptionFilter` that never leaks a stack trace or raw error
message; global rate limiting plus a tighter per-route limit on the two
unauthenticated OTP endpoints (Part 30); every route requires a valid
session by default (`JwtAuthGuard` as a global `APP_GUARD`, opt-out only
via `@Public()`); every service method takes the caller's `accountId` as an
explicit server-resolved argument, never a client-supplied id (Business
Rule 14) — cross-account access 404s, never 403s, so an id's mere existence
under someone else's account is never confirmed; admin/analytics routes
carry a second, separate `AdminGuard` on top of that (Decision D9, spec
§48); a real authorization re-audit (Part 30) found and fixed one gap
(`POST /schools` was writable by any parent). `pnpm audit` findings and
what was/wasn't independently fixable: see Part 30's §37 entry.

## 34. Cost Optimization Strategy

Scale-to-zero compute (Azure Container Apps, Consumption plan — live in
staging), asynchronous document processing, OCR-first (AI only when
needed, and only vision-fallback below `OCR_CONFIDENCE_THRESHOLD`),
self-hosted OCR/malware scanning (no per-call vendor cost), a provider
abstraction layer that avoids lock-in to any single paid vendor before the
product needs it, and content-hash deduplication so a byte-identical
re-upload never re-enters the (relatively expensive) OCR/AI pipeline.

## 35. Scalability Strategy

MVP intentionally runs as 1 NestJS service + 1 Python worker + 1 Postgres +
1 object store + 1 queue (spec §66). The worker's Container App scale rule
(in the Bicep, `infrastructure/azure/main.bicep`) is KEDA-driven off the
`document.scan.requested` queue depth, so worker replica count already
scales independently of the API — the one piece of horizontal scaling
designed in from the start, since document processing load and API request
load have very different shapes. Additional OCR workers beyond that,
processing-stage caching, or a dedicated analytics warehouse are explicit
Phase 2+ extension points, not built prematurely.

## 36. Phase 2 Roadmap & Known Limitations

See `docs/product/roadmap-phase2.md` for the full list (spec §67's Phase 2
extension points, plus what Part 35's launch-readiness review would still
flag). Headline known limitations as of this state of the repo: production
cutover is blocked on a production Supabase project (staging is live and
verified — see §29); the Auth0 ROPG path is code-complete but untested
against a live tenant; GoDaddy SMTP email is wired but inert until a real
mailbox password is supplied (`EMAIL_PROVIDER` stays `console`); WhatsApp
delivery remains mocked pending a Meta Business app; no concurrent-upload
load test or KEDA replica-ceiling tuning has been run against the live
staging environment yet; no automated storage-retention purge job exists
yet (§31); Part 35's full 16-screen/19-flow/Business-Rules-1-15 manual
walkthrough was never performed.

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

**Part 33 (Deployment to Azure) was originally deferred, then picked back
up and executed for real** — not the draft/unverified state described in
earlier revisions of this README. Summary (full phase-by-phase record:
`~/.claude/plans/atomic-riding-turing.md`):

- Fixed `apps/api/Dockerfile`'s `prisma generate` bug — root cause was a
  pnpm virtual-store symlink moving the shell's physical working directory
  further than a relative `../../` path assumed, not a genuine Prisma/CLI
  resolution limitation.
- `infrastructure/azure/{main,acr}.bicep` deployed for real against a live
  Azure subscription: Key Vault (user-assigned managed identity — a
  system-assigned identity deadlocks a Container App's very first deploy,
  see the Bicep's `appIdentity` comment), Azure Service Bus (real queue
  provider implementations on both the TS and Python sides, not stubs),
  Azure Blob Storage, a shared Azure AI Foundry account with cost-tiered
  model deployments, and GoDaddy SMTP email wiring (inert until a real
  mailbox password is supplied).
- **Staging is live and verified**: `edubell-api-staging`/
  `edubell-worker-staging` both `Running`, `/api/docs` returns 200, a
  protected route correctly 401s, and a real `POST /auth/otp/request`
  against a genuinely empty Supabase database returned the correct
  business-logic response.
- `deploy.yml`/`pr-checks.yml` (Part 32) are no longer just YAML-valid —
  both have run for real against GitHub Actions, including path-filtered,
  registry-cached Docker builds and a Turborepo local cache (Phase 8 of the
  Azure plan).
- **Production cutover remains blocked** on one external step: no
  production Supabase project exists yet, so production's `DATABASE_URL`
  was never set and `deploy-production` fails cleanly on exactly that.

Part 34 — Documentation & README Finalization: every one of this file's 36
numbered topics now has real content (no remaining "placeholder, Part 34"
markers) — §5-10 gained a rewritten architecture overview and three new
Mermaid diagrams (document-processing sequence, notification flow,
updated high-level architecture reflecting the shared-OTP/Google/admin/
consent additions that landed after the original diagram was drawn);
§13-20 were corrected for actual verified-vs-designed-only status per
technology choice (a new column distinguishing "real, live-verified" from
"code-complete, credential-gated" from "written, never deployed"); §27-36
were rewritten from "see docs/X (placeholder)" pointers into real content
reflecting Parts 28-32's actual work. All 14 previously-placeholder
`docs/*.md` files (`docs/ai/*`, `docs/api/api-overview.md`,
`docs/architecture/{ai-architecture,analytics,architecture-overview,
deployment,document-processing,notifications}.md`, `docs/product/*`,
`docs/security/security-model.md`) now have genuine content;
`docs/architecture/security.md` (already substantial from Part 5) was
updated for the shared-OTP/Google auth rework and Part 29/30's admin-guard
and hardening additions rather than left describing the superseded
dual-independent-OTP design. `docs/database/{database-schema,erd}.md` were
already accurate and needed no changes (confirmed by counting Prisma
models: 15, matching what both docs already claimed).

**Next**: production Supabase project setup (the sole remaining blocker on
Part 33's production cutover), then Part 35 (MVP Hardening / Launch
Readiness Review) — the 19-flow/15-business-rule manual walkthrough has
still never been performed. `docs/product/roadmap-phase2.md` carries the
full, honest list of what's left.

**2026-08-24 — Admin SPA extracted to its own repo** (ad hoc infra change,
outside the numbered roadmap, done on the `feature_ui/ux` branch alongside
mobile UI work): `apps/admin` was removed from this monorepo and now lives
at [EduBell-Admin](https://github.com/vidhi1210/EduBell-Admin) as a
standalone pnpm workspace, so the admin dashboard and the mobile app can be
deployed and versioned independently ahead of a possible future move away
from this monorepo's single-service architecture. The new repo vendors
local copies of `@edubell/shared-types`/`@edubell/api-client` (not a
workspace dependency or git submodule back to this repo) — a deliberate
stepping stone that builds/deploys standalone today with no private
registry required, at the cost of needing manual re-sync if those two
packages' API-relevant shape changes here. No API-side changes were needed
(`CORS_ALLOWED_ORIGINS` was already env-driven, not hardcoded to a
same-repo admin origin).

**2026-08-27 — Admin console expanded from Part 29's dashboard MVP to a
full 10-module console** (ad hoc build, outside the numbered roadmap,
spanning both this repo and `EduBell-Admin`): Part 29 shipped exactly one
admin screen (a live dashboard). It's now Dashboard, Users & Children,
Events, Documents/Uploads, AI Quality, Notifications, Analytics, Trust &
Safety, Admin & Audit, and Configuration — nine new backend modules under
`apps/api/src/admin/` plus the pre-existing root, each with its own
explicitly-guarded controller, and nine corresponding new screens in the
separate `EduBell-Admin` repo. Full architecture, module-by-module
responsibilities, routes, RBAC model, analytics approach, and PII/audit
approach: [§15a](#15a-admin-console-architecture). Highlights not repeated
there: the AI Quality module required an actual pipeline behavior change,
not just a new read endpoint — `DocumentProcessingJob` was designed from
Part 2 to hold one row per pipeline stage attempt but only ever accumulated
one (`stage="BUSINESS_RULES"`, written once at the end); the scan-completion
listener and business-rules service now also write `SCAN`, `OCR`,
`AI_EXTRACT`, and (on a child-match miss) `CHILD_MATCH` rows, so a
successful document accumulates 4 job rows instead of 1 — `critical-flows.e2e-spec.ts`
and the business-rules unit tests were updated to assert the new row counts
rather than let this regress silently. Schema additions: `Account.statusReason`/
`statusUpdatedAt`/`statusUpdatedBy` (a denormalized, display-only cache of
the *current* suspension state — full history stays in `AuditLog`),
`SystemConfig.description`, and a round of indexing (`Account`, `Child`,
`Document`, `Event`, `NotificationJob`, `DocumentProcessingJob`, `AuditLog`)
plus a `pg_trgm` GIN trigram index on `accounts.display_name` for the Users
screen's fuzzy admin search at scale — no new tables were needed anywhere;
every module builds on tables that already existed (`SystemConfig` and
`AnalyticsDailySnapshot` had sat unused since Part 2 specifically for this).
Zero new frontend dependencies were added to `EduBell-Admin` (still no
router/state-library/UI-library/charting-library), and `packages/shared-types`'s
new DTO-mirroring interfaces were manually re-synced into that repo's local
copy per its own documented drift-caveat process (§15).

**2026-09-09 — Async document processing: Inbox tab + real push
notifications** (ad hoc feature, outside the numbered roadmap): the
document/OCR/AI pipeline was already fully asynchronous server-side
(queue-based) — the only synchronous-feeling part was mobile immediately
dropping the parent onto a polling Processing Status screen after every
upload/paste. That's now a lightweight, non-polling confirmation screen
(`apps/mobile/app/(app)/documents/[id]/uploaded.tsx`) with "Go to Inbox"/
"Done" buttons, and the previously-placeholder **Inbox** tab
(`apps/mobile/app/(app)/(tabs)/inbox.tsx`) is now a real screen: every
uploaded/pasted document, newest first, refetched on focus rather than
polled — a full history (a `COMPLETED` document still shows, just with a
"reviewed" summary instead of an action), tapping a `REVIEW_REQUIRED` row
opens Review Extracted Events, anything else opens the existing Processing
Status screen. `GET /documents` gained `pendingReviewCount`/
`activeEventsCount` per row (one batched `Event` query + a JS reduce,
not N+1 — `FakePrismaService` has no `groupBy`) so an Inbox row can say "3
events to review" without a second round trip.

On top of that, a **real push notification** now fires the moment a
document first reaches `REVIEW_REQUIRED` with a surviving candidate
(`NotificationsService.notifyDocumentReadyForReview`, called from
`BusinessRulesService`, reusing the general PUSH-channel preference
toggle reminders already use) — closing the loop on "upload and walk
away" without the parent having to remember to check back. This required
building real push end-to-end, not just wiring: mobile registers the
device's *native* token (`expo-notifications`' `getDevicePushTokenAsync()`
— an FCM registration token on Android, a raw APNs hex token on iOS —
deliberately not Expo's own push-relay token, since the backend talks to
FCM/APNs directly) once authenticated and fully onboarded, and a tap
deep-links straight into that document's Review screen. `FcmApnsPushProvider`
(`apps/api/src/providers/push/fcm-apns.provider.ts`), previously an
unimplemented stub, is now a real implementation — `firebase-admin` for
Android, `@parse/node-apn` for iOS — following this repo's standard
provider pattern (credential-gated real implementation, `console` mock
otherwise; a device missing its platform's credentials fails only that one
send rather than throwing). New `APNS_PRIVATE_KEY` env var (the `.p8` key
content — `APNS_KEY_ID`/`APNS_TEAM_ID`/`APNS_BUNDLE_ID` already existed as
placeholders) and matching Key Vault secret + GitHub Actions secret wiring
for both credential sets in `infrastructure/azure/main.bicep`/`deploy.yml`.
**Real delivery is not yet live** — it activates automatically the moment a
Firebase service-account JSON and/or Apple `.p8` key are supplied as
GitHub secrets (`PUSH_PROVIDER` flips from `console` to `fcm-apns`
automatically, same "stays inert until a real value shows up" pattern as
`EMAIL_PROVIDER`/`PII_REDACTION_PROVIDER`), and testing it for real requires
a custom dev-client build (`eas build`/local prebuild) rather than Expo Go,
which doesn't support remote push on Android since SDK 53. (Superseded the
next day — see 2026-09-10 below: the iOS half of this went live.)

**2026-09-10 — TestFlight distribution + real iOS push notifications went
live** (ad hoc infra work, outside the numbered roadmap): the mobile app is
now linked to EAS project `@edubell360/edubell` (`apps/mobile/eas.json` —
build profiles plus a `submit.production.ios` block carrying the Apple Team
ID and an App Store Connect API key), and the first build was submitted to
TestFlight (bundle id `com.edubell.app`, Apple Team `9ZY6CNUSH9`). Two gaps
surfaced getting there, both fixed:
- EAS's remote build server starts from a clean checkout, so
  `packages/{shared-types,api-client,ui}/dist` — gitignored, and what those
  packages resolve via per this file's "internal `@edubell/*` packages"
  convention — was simply missing, failing Metro's bundling step outright.
  An `eas-build-post-install` hook in `apps/mobile/package.json` now builds
  them (`pnpm exec turbo run build --filter=...@edubell/mobile`) before the
  native build starts.
- `deploy.yml`'s `azure/arm-deploy` step passes every Bicep parameter as one
  flat `key=value key2=value2 ...` string, which broke the moment a real
  multi-line secret (`APNS_PRIVATE_KEY`'s PEM content) was supplied for the
  first time ("ERROR: Unable to parse parameter: PRIVATE"). Fixed by storing
  `APNS_PRIVATE_KEY` — and, pre-emptively, `FCM_SERVICE_ACCOUNT_JSON`, same
  risk once Android push credentials are added — as base64 in GitHub
  Secrets, decoded back to the real value once inside `main.bicep`.

With `APNS_KEY_ID`/`APNS_TEAM_ID`/`APNS_PRIVATE_KEY` now real secrets,
staging's `PUSH_PROVIDER` auto-flipped to `fcm-apns` on redeploy — real iOS
push notification delivery is confirmed working end-to-end on a real
device via TestFlight (upload → `REVIEW_REQUIRED` → push notification
received, tap opens the Review screen). Android/FCM stays on `console`
until a Firebase service-account JSON is supplied.

**2026-09-23 — Three cost-reduction cutovers off Azure's per-usage/fixed-cost
services** (ad hoc infra work, outside the numbered roadmap; also tore down
all production-environment Azure resources this same day, keeping only
staging, since production had no active users yet and the running cost
wasn't justified):

- **Object storage: Azure Blob → Cloudflare R2.** `CloudflareR2Provider`/
  `R2StorageClient` were previously pure stubs (every method threw "not yet
  implemented") despite their doc comments implying otherwise — implemented
  for real (AWS S3 SDK / boto3 against R2's S3-compatible endpoint) as part
  of this cutover. All 34 existing staging documents' blobs were migrated
  from Azure to the new R2 bucket first (same keys), so nothing already
  uploaded broke when `STORAGE_PROVIDER` flipped.
- **Container registry: Azure Container Registry → GitHub Container
  Registry.** `deploy.yml` now pushes to `ghcr.io/edubell360` via the
  workflow's own `GITHUB_TOKEN` (no more `AZURE_CREDENTIALS`-gated ACR
  login just to push an image); Azure Container Apps pulls the (private)
  images using a GitHub PAT (`GHCR_PAT`/`GHCR_USERNAME` secrets).
- **Queue: Azure Service Bus → Postgres.** The biggest of the three —
  `PostgresQueueProvider` (`apps/api/src/providers/queue/`) backs
  `QUEUE_PROVIDER=postgres` onto a new `QueueMessage` Prisma model, reusing
  this app's existing Postgres rather than a separate paid message broker.
  Decision D4 (the worker has zero direct Postgres access) still holds in
  full: the two worker-bound queues
  (`document.scan.requested`/`document.process.requested`) are polled by
  the Python worker's new `HttpPollingQueueClient` over a small new
  authenticated HTTP surface (`apps/api/src/internal-queue/` —
  `InternalWorkerAuthGuard` checks a shared-secret bearer token,
  `INTERNAL_WORKER_SECRET`) instead of a direct DB connection; the worker
  publishes its own completion messages
  (`document.scan.completed`/`document.process.completed`) back through
  the same surface for `PostgresQueueProvider`'s in-process
  `subscribe()` to pick up. `AzureServiceBusProvider`/
  `AzureServiceBusQueueClient` were deleted outright (not kept as a
  parallel option) — verified with a genuine cross-process round trip
  (real Python `HttpPollingQueueClient` → real running NestJS API → real
  Postgres) before shipping, not just unit tests. The worker's KEDA
  scale-from-zero rule was ported from Azure Service Bus's `azure-servicebus`
  scaler type to KEDA's `postgresql` scaler (counting pending
  `document.scan.requested` rows) — **not yet verified against a real
  scale-from-zero event on staging**, worth confirming directly (upload a
  document while the worker is scaled to zero, watch it wake up).

**2026-10-29 — KEDA scale-from-zero bug found and fixed** (ad hoc fix,
outside the numbered roadmap): the above caveat turned out to hide a real
bug. A paste-text upload sat stuck indefinitely on staging — the
`postgres-queue-scale` rule's query only counted pending
`document.scan.requested` rows, but paste-text skips scanning entirely and
enqueues straight onto `document.process.requested`, so the scaler saw
zero pending work and never woke the worker up from `workerMinReplicas=0`
at all. `workerMinReplicas` was bumped to 1 on staging as an immediate
(costly, always-on) workaround, then reverted back to 0 once the query
itself was fixed to count both worker-bound queues. Confirmed live via
`ContainerAppSystemLogs_CL`: the worker correctly scaled down earlier, then
showed zero scale-up activity despite a real pending message — not a
transient delay, a genuine gap in what the rule was watching.

**2026-12-19 — Azure AI removed** (first step of the Document Intelligence
Engine brief): the Azure AI Foundry providers (API and worker), the Azure AI
Language PII provider, and their SDKs, env vars, secrets and Bicep wiring are
gone. The worker now runs `AI_PROVIDER=claude` with `claude-haiku-5-5` and
needs a `CLAUDE_API_KEY` GitHub secret per environment. Azure hosting (Container
Apps, Key Vault, Blob Storage) stays. PaddleOCR stays until the new pipeline
replaces it. Not yet run against the live Anthropic API.

**2026-12-19 — Mobile app moved to its own repo**: `apps/mobile`, `packages/ui`
and `packages/api-client` now live in
[EduBell-Mobile](https://github.com/EduBell360/EduBell-Mobile). It keeps its
own copy of `packages/shared-types`, so an API response change must be made in
both repos. Paths under `apps/mobile` in older entries refer to that repo.

**2026-12-22 — Document Intelligence Engine rebuild, and the legacy
Document/Event/OCR pipeline removed** (`Vidhi_dev`, not yet merged to `main`):
the full Document Engine brief is implemented — the new `uploads`,
`canonical_documents`, `extraction_runs`, `canonical_items`, `family_items`,
`school_section_map`, `language_registry`, `prompt_versions`,
`review_feedback`, and `review_questions` tables (`Child.dateOfBirth` is
untouched throughout); a SAS-style direct-to-blob intake endpoint with daily
quota, file limits and L1 exact-hash dedup; real `ClaudeDocumentAiProvider`
extraction with Sonnet-5.5-once escalation, replacing PaddleOCR/vision-fallback
entirely; the `family_items` review screen API (confirm/edit/reject/merge),
review questions (child/date/section-label, D18's `whole_family` vs
`ambiguous` child-matching), and push notifications updated for the new flow.

With the new pipeline proven end-to-end, the entire legacy
Document/Event/EventHistory/BusinessRules module tree, the old classify-based
`AiProvider`, the Python `apps/document-worker` (PaddleOCR, its own queue
client, Azure Blob client) and the `apps/api/src/internal-queue/` HTTP-polling
bridge that fed it were deleted outright, not kept as a parallel path —
`packages/shared-types`, admin routes/DTOs, and `analytics.service.ts` were
rewired to the new model (an `EduBell-Admin` follow-up — reshaping its
Documents screen to Uploads, dropping its Events/AI-Quality screens outright,
and the `events-by-type`/`events-by-grade` route renames — is still pending in
that separate repo). `critical-flows.e2e-spec.ts` was rewritten end-to-end
against the new surface. Verifying the rewritten suite against the real
docker-compose ClamAV container also surfaced and fixed a genuine pre-existing
bug: `ClamAvScannerService` never stripped clamd's trailing NUL byte before
`.trim()`, so every clean scan fell through to a thrown error and 500'd before
upload confirmation could ever reach the extraction stage.

A generated migration (`20261222073907_document_engine_removal_cutover`) drops
the old tables and enums; it has been reviewed but deliberately **not yet
applied** to any database — that is schema DDL and is left for a human to run.
Sections 6, 7, 19, 20 and 26 below still describe the now-deleted Python
worker/PaddleOCR architecture and have not yet been rewritten for the new
pipeline; treat them as historical until that follow-up lands.

**2026-12-22 — Document Intelligence Engine brief steps 6–10 completed**
(`Vidhi_dev`, same branch as above, no schema changes — every new behavior
below reuses columns already created by the migration above): cross-family
canonical-document reuse (D10, brief §9) — eligibility gated on
`audience_scope`/`contains_child_name`/`doc_type`/`doc_confidence`, matched by
exact content hash (L1) or a hand-rolled 64-bit perceptual dHash (L2,
`perceptual-hash.ts`, image uploads only) ahead of a SimHash text fingerprint
(L3, `simhash.ts`) on the write path, with the existing `eligibleForReuse`
column doubling as the "flagged for internal review" switch (a family
reporting a reused item, or three families independently making the same
correction, both flip it off via `CanonicalReuseService.flagForReview`);
D19's `school_section_map` label→grade/section learning loop (a label
auto-resolves, no review question, after 3 matching parent answers;
conflicting answers just stop counting); event-level duplicate/follow-up
flagging (brief §8/D23, Jaccard title-overlap + date match, never a silent
merge); D20's "old notice" check (a circular whose items are all dated in the
past adds nothing, told to the parent as such); a nightly raw-file retention
purge (`RetentionService`, `RAW_RETENTION_DAYS`) and immediate blob deletion on
account removal; `PipelineHealthService` polling the five brief §14 alert
conditions (queue age, p95 processing time, Sonnet escalation rate, dedup-hit-rate
drop, edit/reject rate) on a cron, logging the same distinctly-markered
`ALERT:`/`POISON_QUEUE` convention already used elsewhere; an AWS Bedrock
India (`BedrockDocumentAiProvider`) fallback for `DOCUMENT_AI_PROVIDER=bedrock`
(D2) — **code-complete but untested against a live Bedrock endpoint**, no AWS
credentials exist in this build pass, and its model IDs are flagged in
`.env.example` as the India profile's current Haiku 4.5/Sonnet 5 generation,
not the 5.5 generation D3 names for the primary Anthropic path (verified via
live lookup, not assumed); and a consent gate (`ConsentService.hasActiveConsent`)
wired into `UploadExtractionListener` ahead of every extraction call,
deliberately permissive by default (no consent record at all is treated as
granted, since there is no registration-time auto-grant flow to assume
otherwise) and blocking only on an explicit `WITHDRAWN` record.

Verified against the real docker-compose Postgres/ClamAV: `critical-flows.e2e-spec.ts`
passes 24/25 (the one failure is the still-unapplied migration above). Fixing
that run from 10 failures down to 1 also surfaced and fixed two unrelated
pre-existing bugs: `LocalInProcessQueueProvider.enqueue()` silently dropped any
error thrown by a queue handler (now logged, never swallowed), and several e2e
fixtures used hardcoded calendar dates that D20's new "old notice" check
correctly started rejecting once real time caught up to them (now computed
relative to the run's own clock).

**2026-12-23 — EduBell-Mobile re-pointed at the Document Engine, plus four
small additive backend endpoints** (`Vidhi_dev`, backend side; EduBell-Mobile
side on a new `vidhi-dev-document-engine-rewrite` branch, not yet pushed):
with the legacy Document/Event pipeline gone (see 2026-12-22 above),
EduBell-Mobile was still built entirely against it and broken against the
real API. Comparing every mobile screen against the new `FamilyItem`/`Upload`
shapes found four gaps the UI genuinely couldn't be preserved through without
new backend surface — each one resolved by adding a small, additive field or
endpoint rather than changing the UI, per explicit product decision ("UI/UX
should not change"):
- `category` (nullable, mirrors the old 15-value `EventType` 1:1) added to
  `FamilyItem`/`CanonicalItem` — `itemType`'s 5 coarse values can't drive the
  mobile app's existing per-category icon/color system on their own.
- `POST /family-items` — direct manual creation (`uploadId: null`,
  `reviewStatus: CONFIRMED` immediately), for the Add Event screen's typed-in
  form, which has no `Upload` behind it.
- `DELETE /family-items/:id` — a true hard-delete-shaped action for Event
  Details' existing no-reason "this can't be undone" confirm alert; a
  timestamped soft delete (`deletedAt`) under the hood, consistent with this
  codebase's standing soft-delete convention, but behaves exactly like a hard
  delete from the API/UI's point of view.
- `POST /uploads/:id/retry` — re-enqueues the same already-uploaded file for
  the Processing Status screen's "Reprocess Document" button, since
  re-uploading identical bytes just returns the existing dedup'd `Upload`
  rather than doing any new work.

Two more small additive fields closed gaps found along the way:
`UploadResponseDto.originalFilename` (already stored, just not returned
before) and `FamilyItem.location` (`EventForm.tsx`'s location input had no
backend field to bind to). `packages/shared-types` also gained a
`ReviewQuestion` interface mirroring `ReviewQuestionResponseDto` — it had a
real DTO since the 2026-12-22 rebuild but no hand-authored mirror, an
oversight from that pass.

On the mobile side: every screen/component referencing the old
`AcademicEvent`/`AcademicDocument`/`EventType`/`DocumentStatus` model (25
files) now reads/writes `FamilyItem`/`Upload`/`FamilyItemCategory`/
`UploadStatus` instead, with date/type-display logic centralized in two
small utils (`event-sort.ts`, `datetime.ts`) so most components only needed a
type-name swap. `GET /family-items` returns every `reviewStatus` (unlike the
old `/events`, which excluded pending/rejected rows server-side), so
calendar/list/history/home screens now filter client-side via a new
`confirmedOnly()` helper. The Review screen's single implicit "unassigned
child" case was extended to all three brief D26 review-question types
(CHILD/DATE/SECTION_LABEL) — DATE reuses the existing date/time picker,
SECTION_LABEL is new UI (a grade multi-select + free-text sections field);
answering a question never auto-confirms the item server-side, so the
screen chains its own confirm() call after each answer, same as the old
single-case "Assign & Confirm" button always implied. The Inbox screen's
per-row "N events to review"/"N events added" count line — sourced from
`AcademicDocument.pendingReviewCount`/`activeEventsCount`, which don't exist
on `Upload` — is now computed client-side with one `/family-items?uploadId=X`
fetch per terminal upload row. The review screen also gained its first UI
for `possibleDuplicateOfId` (a "Merge" prompt) and `isSharedFromCanonical` (a
"Report" prompt), both previously backend-only.

Verified: `pnpm -r build`, `pnpm --filter api test` (290/290), and
`pnpm --filter api test:e2e` all pass on the backend side (extended with 3
new cases for manual-create/delete/retry); on the mobile side, `pnpm install`
+ `pnpm -r build` (typecheck) and `eslint` both pass clean across the whole
EduBell-Mobile monorepo, and `expo export --platform ios` bundles all 1545
modules with no resolution errors. Not yet done: a manual device/simulator
walkthrough against a live local API, and pushing the mobile branch for
review.
