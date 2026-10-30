# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

EduBell is a **parent-focused** academic event manager for Indian parents — not a school
management system, not a generic calendar. It turns school communications (circulars,
PDFs, WhatsApp documents, screenshots) into structured, actionable events. Full product
context lives in `README.md` (36-topic outline covering architecture, data flow, tech
stack rationale, security model, etc.) — read the relevant section there before making
changes in an unfamiliar area.

The build follows an explicit 35-part incremental roadmap (schema → core CRUD →
document pipeline → AI/OCR → notifications → admin/analytics → hardening → CI/CD →
deployment → docs). Current progress is tracked in `README.md` §37
("Build Roadmap & Current Status"). **Update that section whenever you complete a part.**
The original approved plan (full roadmap + Decisions D1–D9 rationale) lives at
`~/.claude/plans/below-is-the-prompt-distributed-firefly.md`.

## Commands

All commands run from the repo root unless noted; `turbo` fans out per-package respecting
`dependsOn: ["^build"]` (a package's dependencies build before it does).

```bash
pnpm install                              # once, and after any package.json change
pnpm -r build                             # build every package/app (also = typecheck for most)
pnpm build / lint / typecheck / test      # turbo-orchestrated equivalents, repo-wide

# Database (packages/database) — always run before first API start:
pnpm prisma:generate                      # regenerate Prisma client after a schema.prisma change
pnpm prisma:migrate                       # create + apply a migration in dev
pnpm --filter @edubell/database prisma:deploy   # apply existing migrations without creating a new one
pnpm prisma:seed                          # loads reference schools
pnpm prisma:studio                        # browse data

# Infra
docker compose up -d                      # Postgres 16 + ClamAV, both with healthchecks

# Run apps
pnpm --filter api start:dev               # NestJS, http://localhost:3000/api/v1, Swagger at /api/docs
pnpm --filter mobile start                # Expo — press i/a/w or scan the QR with Expo Go
pnpm --filter admin dev                   # Vite admin SPA

# Tests
pnpm --filter api test                    # Jest, all apps/api unit tests (FakePrismaService, no live DB)
pnpm --filter api test -- <pattern>       # e.g. `-- children` runs children.service.spec.ts etc.
pnpm --filter api test:e2e                # Real HTTP round trips (supertest) against real Postgres — see below
pnpm --filter @edubell/<pkg> test         # Vitest for TS packages (validation/config/logging/api-client)
cd apps/document-worker && pytest         # Python worker tests
```

`test:e2e` (`apps/api/test/critical-flows.e2e-spec.ts`) covers the 35-part
plan's 19 named critical flows (registration through admin access) as one
real HTTP walkthrough against the same dev Postgres `docker compose up -d`
already provides — every external vendor stays mock/local/console (see
`apps/api/test/jest-e2e-setup.ts`), but Postgres itself is real, unlike the
FakePrismaService-backed unit tests everywhere else in this repo. It
simulates the Python worker's queue callbacks directly (publishing
`DOCUMENT_SCAN_COMPLETED`/`DOCUMENT_PROCESS_COMPLETED` onto the injected
`QueueProvider`, matching Decision D4's exact message contract) rather than
running the worker process, since Jest only drives the Node side.

A single API test file can also be targeted directly:
`pnpm --filter api exec jest src/children/children.service.spec.ts`.

The mobile app has no automated tests yet; verify changes by typechecking
(`pnpm --filter mobile exec tsc -p tsconfig.json --noEmit`) and fetching Metro's bundle
directly (`curl http://localhost:8081/node_modules/expo-router/entry.bundle?platform=ios&dev=true`)
to confirm the whole workspace dependency graph still resolves — there's no simulator in
this environment.

## Monorepo layout

- `apps/mobile` — React Native (Expo, managed) + Expo Router (file-based routes under `app/`)
- `apps/api` — NestJS, one feature module per domain concept, versioned REST (`/api/v1/...`)
- `apps/document-worker` — Python OCR/AI processing worker (Dockerized; still mostly skeleton — Part 17 wires the queue round-trip)
- `apps/admin` — **extracted to its own repo, [EduBell-Admin](https://github.com/vidhi1210/EduBell-Admin), on 2026-08-24** so the admin SPA and mobile app can be deployed/versioned independently (Decision D9's rationale — admin auth/role logic never shipping in the public app-store binary — still holds, it's now enforced by being a separate repo rather than just a separate app in this one). It vendors its own local copies of `@edubell/api-client`/`@edubell/shared-types` — see that repo's README for the drift caveat and the path to real published versions.
- `packages/shared-types` — enums/models shared TS-side; hand-authored to mirror API response DTOs exactly (not generated from Prisma) — when a DTO's shape changes, update the matching interface here too, **and manually re-sync `EduBell-Admin`'s local copy if the change affects the admin dashboard's API surface**
- `packages/validation` — shared class-validator decorators (e.g. the academic-event-category gate, E.164 phone check)
- `packages/config` — `packages/config/src/env.schema.ts` is the single source of truth for every env var; `loadEnv()` fails fast on boot with a readable error rather than failing deep inside a provider
- `packages/logging` — Pino-based structured logging with mandatory redaction (`REDACTED_PATHS`) of OTPs/tokens/passwords/phone numbers
- `packages/api-client` — thin typed `fetch` wrapper (`ApiClient`) used by mobile (and, via a vendored copy, `EduBell-Admin`); deliberately JSON-only — multipart uploads bypass it (see `apps/mobile/src/api/upload-document.ts`)
- `packages/database` — `prisma/schema.prisma` is the domain-model source of truth (15 tables, 14 enums); `prisma/seed.ts` loads illustrative reference schools

**Internal `@edubell/*` packages resolve via each package's compiled `dist/` output**, not
`src/` directly (see the comment in `tsconfig.base.json`) — a `tsconfig.base.json` "paths"
override pointing at `src/` was tried and reverted because it breaks each package's
`rootDir` constraint once two sibling packages land in one compilation. This means:
**after editing a package other apps depend on, rebuild it** (`pnpm --filter <pkg> build`)
before the change is visible to a dependent app/package — Turborepo's `dependsOn`
handles this automatically for `pnpm build`/`pnpm test`, but a manual `pnpm --filter api
test` after only editing `packages/shared-types` will silently run against stale `dist/`.

## Backend architecture (`apps/api`)

**Provider abstraction pattern**: every external dependency (storage, queue, OTP,
WhatsApp, push, AI) is a TypeScript interface bound via a DI `Symbol` token, with a
working dev/mock implementation and a credential-gated real-vendor implementation
selected at runtime by a `*_PROVIDER` env var — see `apps/api/src/providers/providers.module.ts`
for the factory pattern and `.env.example` for the switch values (`STORAGE_PROVIDER=local|r2`,
`QUEUE_PROVIDER=local|postgres`, `OTP_PROVIDER=mock|http`, etc.). Feature modules
inject the interface token and never know which concrete class is behind it. When adding
a new external dependency, follow this exact pattern rather than reaching for the vendor
SDK directly in a service.

**Auth (Decision D1)**: phone+OTP login is split across two concerns that are easy to
conflate — `OtpChallengeService` (`apps/api/src/auth/otp/`) owns the entire OTP
challenge/response lifecycle (bcrypt-hashed codes, TTL, attempt-lockout, generic error
messages) independent of the OTP vendor; `AuthTokenService`/`Auth0ManagementClient`
(`apps/api/src/auth/token/`) is the sole session-token issuer/verifier once OTP succeeds,
dispatching between `AUTH_MODE=local` (dev-only HS256 signer — **must never run in
production**, enforced by `env.schema.ts`'s `superRefine`) and `AUTH_MODE=auth0` (real
RS256 tokens via Resource-Owner-Password-Grant with a synthetic per-phone-number email
identity). Full flow diagram: `docs/architecture/security.md`.

**Authorization**: `JwtAuthGuard` (`apps/api/src/auth/guards/jwt-auth.guard.ts`) is
registered globally as a second `APP_GUARD` — every route requires a valid session by
default; opt out explicitly with `@Public()`. The guard resolves the account server-side
from the verified token's `sub` claim and attaches it to `request.account`, exposed to
handlers via `@CurrentAccount()`. **Never read an account/ownership id from the request
body or params** — every service method takes the caller's `accountId` as an explicit
first argument resolved this way (Business Rule 14). The established convention when a
resource belongs to another account is to throw `NotFoundException`, not
`ForbiddenException` — this avoids confirming to a caller that a given id exists at all
under someone else's account.

**Soft delete over hard delete**: `Child`, `Event`, `Document`, and `Account` all use a
`deletedAt` timestamp (plus a status enum) rather than a real `DELETE`. This matters
structurally for `Child`→`Event`, which is a required, cascading FK — hard-deleting a
child would silently destroy their entire event history, so "remove child" always soft-deletes.

**Event provenance quartet**: every `Event` row carries `createdBy`/`inputSource`/
`origin`/`processingMethod`, set deterministically by whichever code path creates it
(manual parent entry vs. future AI extraction) and never settable by the client directly.
Every mutation (create/update/delete) is recorded as an append-only row in
`EventChangeHistory` via `EventHistoryService.record()` — one row per changed field on
update, so a single edit can produce several history rows. This is wired at the service
layer, not the DB layer, so any new code path that mutates an `Event` must call
`EventHistoryService` itself.

**Untrusted file uploads** (`apps/api/src/documents/`): `DocumentValidationService` never
trusts the client-supplied MIME type or filename extension. File type detection
(`magic-byte-detector.ts`) is a small hand-rolled signature check rather than a
third-party sniffing library — `file-type` (the obvious choice) is ESM-only and doesn't
interoperate cleanly with this project's CommonJS/ts-jest toolchain, so a minimal
in-repo detector was used instead for exactly the formats this app supports (PDF, JPEG,
PNG, HEIC, HEIF, WebP). A file that fails any check (size, magic bytes, extension
mismatch, PDF page count, image dimensions) is rejected before it ever touches storage
or the database. Uploads are content-hash deduplicated per account (idempotent
re-upload); different accounts never dedupe against each other.

**Testing without a live database**: `apps/api/src/database/test-prisma.helper.ts`
(`FakePrismaService`) is an in-memory stand-in covering just the Prisma query shapes
services actually use (`create`/`find*`/`update`/`count`, `{increment}`, `{gt}`, `{in}`
filters). It's deliberately not a full ORM mock — extend it per-model as new services
need more query surface. Two behaviors worth knowing if a test's before/after diff looks
wrong: `find*` methods return **shallow copies**, not live references (mirroring real
Prisma — otherwise a "before" variable would silently reflect an "after" mutation done
through a separate `update()` call), and row timestamps use a monotonic counter to avoid
same-millisecond ordering flakiness in `orderBy` tests. `apps/api/src/config/test-config.helper.ts`
(`fakeAppConfigService()`) does the equivalent for `AppConfigService` in provider/service tests.

**Never expose Prisma entities directly** — every controller returns a hand-authored
response DTO (`dto/*-response.dto.ts`), even when it looks like it could just return the
Prisma row. This is also why `packages/shared-types` interfaces are hand-authored to
match those DTOs rather than generated from `schema.prisma`.

**Push notifications** (`apps/api/src/providers/push/`): unlike most providers in this
repo, `FcmApnsPushProvider` is a real, functioning implementation, not just a
credential-gated stub — `firebase-admin` for Android (the raw FCM registration token
mobile registers works directly, no extra wrapping needed) and `@parse/node-apn` for
iOS (a real HTTP/2 APNs client, authenticated with a `.p8` Auth Key — `APNS_PRIVATE_KEY`
holds the key's PEM content itself; `APNS_KEY_ID`/`APNS_TEAM_ID` alone only identify it).
The two platforms are independent delivery paths with independent credential
requirements — a device missing its platform's credentials fails only that one send
(`success: false`), never throws and takes a whole `sendBatch()` call down with it.
`PUSH_PROVIDER` flips from `console` to `fcm-apns` automatically the moment either
credential set is supplied (same "stays inert until a real value shows up" pattern as
`EMAIL_PROVIDER`/`PII_REDACTION_PROVIDER`) — live on staging as of 2026-09-10 (iOS side;
Android/FCM still awaits a Firebase service-account JSON). `NotificationsService.notifyDocumentReadyForReview`
(called from `BusinessRulesService` the moment a document first reaches
`REVIEW_REQUIRED` with a surviving candidate) is the one call site today; it reuses the
existing general PUSH-channel `NotificationPreference` toggle rather than a dedicated one.

`APNS_PRIVATE_KEY`/`FCM_SERVICE_ACCOUNT_JSON` are stored as **base64** in GitHub
Secrets, not raw — `deploy.yml`'s `azure/arm-deploy` step passes every Bicep parameter
as one flat space-separated `key=value` string, which can't parse a value containing
real newlines (a `.p8` key's PEM content, or Firebase's pretty-printed JSON key file,
both always have them; hit live in staging as "ERROR: Unable to parse parameter:
PRIVATE"). `main.bicep` decodes both back to the real value once, right where each Key
Vault secret is created (`base64ToString(...)` in `kvSecretApnsPrivateKey`/
`kvSecretFcmServiceAccount`) — local dev's `.env` is unaffected, still raw PEM/JSON,
since it never passes through this parameter string.

**Object storage** (`apps/api/src/providers/storage/`, `apps/document-worker/src/storage_client/`):
`CloudflareR2Provider`/`R2StorageClient` are real implementations (AWS S3 SDK / boto3
against R2's S3-compatible endpoint, `forcePathStyle: true`, `region: "auto"`) — a
2026-09-23 cost-reduction cutover off Azure Blob Storage (per-environment Storage
account + egress fees). `STORAGE_PROVIDER` flips from `azure-blob` to `r2` automatically
once R2 credentials exist, same "stays inert until configured" pattern as push. Existing
documents' blobs need a one-time copy from Azure to R2 (same `storageKey`, new bucket)
before flipping the switch on a given environment — `Document` rows don't track which
provider a given key lives in, so a naive flip would orphan every already-uploaded file.

**Queue** (`apps/api/src/providers/queue/postgres-queue.provider.ts`,
`apps/api/src/internal-queue/`, `apps/document-worker/src/queue_client/http_polling_queue_client.py`):
`PostgresQueueProvider` is a real implementation backing `QUEUE_PROVIDER=postgres` — a
2026-09-23 cost-reduction cutover off Azure Service Bus (fixed monthly cost regardless of
usage), reusing this app's existing Postgres (`QueueMessage` model) instead of a separate
broker. Unlike every other provider swap, this one is **not** optional/credential-gated —
`QUEUE_PROVIDER` is unconditionally `postgres` in `main.bicep` now (`AzureServiceBusProvider`
was deleted outright, not kept as a parallel option).
Decision D4 (the worker has zero direct Postgres access) still holds in full: the two
worker-bound queues (`document.scan.requested`/`document.process.requested`) are polled by
the worker's `HttpPollingQueueClient` over `apps/api/src/internal-queue/`'s HTTP endpoints
(`InternalWorkerAuthGuard` checks a shared-secret bearer token, `INTERNAL_WORKER_SECRET` —
**not** a parent JWT, so these routes are `@Public()` + `@SkipThrottle()`'d, opted out of
both the global auth guard and the 20-req/min rate limit a 500ms poll loop would blow
through immediately), never a direct DB connection; the worker publishes its own
completion messages back through the same surface (`POST .../enqueue`) for
`PostgresQueueProvider`'s in-process `subscribe()` to pick up. `claimNext()`/`complete()`/`fail()`
are exposed as public methods beyond the `QueueProvider` interface specifically so the
internal-queue controller can call them directly (`PostgresQueueProvider` itself is
exported from `ProvidersModule`, not just its `QUEUE_PROVIDER` token). The atomic message
claim is an optimistic `updateMany` guarded by the exact row state just read (`id` +
`status` + `attemptCount`), not a raw `SELECT ... FOR UPDATE SKIP LOCKED` — a losing
racer's `updateMany` just matches zero rows (retried next tick) rather than double-claiming,
and this composes with `FakePrismaService`'s plain `updateMany`/`gte`/`lte` support
(both added for this) rather than needing a `$queryRaw` escape hatch the fake can't express.
The worker's KEDA scale-from-zero rule (what wakes it up from `workerMinReplicas=0`) was
ported from Azure Service Bus's `azure-servicebus` scaler to KEDA's `postgresql` scaler.
**Hit a real bug confirming this live (2026-10-29)**: the query originally only counted
pending `document.scan.requested` rows, mirroring the old Service Bus rule's exact scope
— but a paste-text upload skips scanning entirely and goes straight to
`document.process.requested`, so the scaler saw zero pending work and never scaled the
worker up at all, leaving a real paste-text job stuck indefinitely (`workerMinReplicas=0`
with nothing ever waking it). `workerMinReplicas` was bumped to 1 on staging as an
immediate (costly) workaround, then reverted back to 0 once the query itself was fixed to
count both worker-bound queues (`document.scan.requested` **or** `document.process.requested`).
Lesson: a scale rule scoped to only one of several queues a worker drains is a latent
"stuck forever" bug for any flow that can reach the worker via a different queue —
check every enqueue call site reaches a queue the scale rule actually watches, not just
the most common one.

## Mobile architecture (`apps/mobile`)

Expo Router file-based routes under `app/`, split into `(auth)` and `(app)` groups.
`AuthProvider` (`src/store/auth-context.tsx`) is the single source of truth for session
state, backed by `expo-secure-store` (never plain storage — these are bearer
credentials). Both `(auth)/_layout.tsx` and `(app)/_layout.tsx` redirect based on
`useAuth().status`, so a signed-out parent hitting any `(app)` route directly bounces to
login rather than seeing a 401 from its first API call.

`src/api/client.ts` exports the shared `apiClient` (an `ApiClient` from
`@edubell/api-client`, JSON-only). The one exception is document upload
(`src/api/upload-document.ts`), which does a raw multipart `fetch` directly since file
uploads need a browser/RN-generated boundary that a JSON-only client can't produce.

No native item-picker dependency is installed — `ChipSelect` (`packages/ui/src/
ChipSelect.tsx`) backs single-select choices (e.g. the constrained event-category
picker). Date/time entry, however, now goes through `@react-native-community/
datetimepicker` everywhere it appears — `DateOfBirthField` (date-only, Add/Edit Child)
and `EventDateTimeField` (date+time, Add/Edit Event's start/deadline fields) — after an
earlier "plain text, no picker dependency" simplification for event dates turned out to
read as a bug ("cannot open datepicker") once `DateOfBirthField` had already set the
expectation of a real picker elsewhere in the app. `EventForm` still emits plain ISO
strings from these fields (parsed via `src/utils/datetime.ts` as before), so the
add/edit submit code didn't need to change, only the input control did.

`apps/mobile/metro.config.js` sets `watchFolders`/`unstable_enableSymlinks` for
pnpm-workspace symlink resolution — do not add `disableHierarchicalLookup`, which breaks
resolution of nested pnpm dependencies (tried once, reverted). Any workspace package
consumed by mobile that ships compiled output using modern JS syntax (async/await,
object spread) needs `@babel/runtime` as its own **direct** dependency, not just a
transitive one — Metro's babel pipeline processes each package's `dist/` output in
isolation and won't find the runtime helper otherwise (hit twice: `packages/ui`, then
`packages/api-client`).

**Push notifications** (`src/api/push-notifications.ts`): registers the device's
**native** push token via `expo-notifications`' `getDevicePushTokenAsync()` — an FCM
registration token on Android, a raw APNs hex token on iOS — deliberately not
`getExpoPushTokenAsync()`'s Expo-relay token, since `FcmApnsPushProvider` on the backend
talks to FCM/APNs directly, not through Expo's own push service. Registration is
triggered once from `(app)/_layout.tsx`'s `AppLayoutGate`, gated on the account being
both authenticated and fully onboarded, and is best-effort (a denied permission or a
simulator with no push capability just means no token gets registered, never a blocking
error). A notification tap deep-links via `addNotificationResponseReceivedListener`
straight into the relevant document's Review screen using the `documentId` carried in
the notification's `data` payload. **Testing this for real requires a custom dev-client
build or a TestFlight/production build** — Expo Go does not support remote push on
Android since SDK 53 and is unreliable for it on iOS. Confirmed working end-to-end on a
real device via TestFlight on 2026-09-10 (staging's `PUSH_PROVIDER=fcm-apns`, iOS side).

**EAS / TestFlight builds**: the project is linked to EAS project `@edubell360/edubell`
(`apps/mobile/eas.json` — `development`/`preview`/`production` build profiles, plus a
`submit.production.ios` block with the Apple Team ID, App Store Connect API key
path/Key ID/Issuer ID, and `ascAppId`). Run from `apps/mobile`:
`npx eas-cli build --platform ios --profile production` then `npx eas-cli submit
--platform ios --profile production --latest`. Two gotchas hit setting this up:
- **`dist/` is gitignored** (see "Internal `@edubell/*` packages" above), so EAS's clean
  remote build snapshot never has `packages/{shared-types,api-client,ui}/dist` and Metro's
  "Bundle JavaScript" phase fails outright on a fresh build. Fixed with an
  `eas-build-post-install` script in `apps/mobile/package.json`
  (`cd ../.. && pnpm exec turbo run build --filter=...@edubell/mobile`) that compiles
  them on EAS's server before the native build starts.
- The App Store Connect app record's bundle ID is **immutable once a build has actually
  been attached to it** (Apple's ITMS-90055) — double check the bundle ID dropdown
  resolves to `com.edubell.app` (not e.g. `com.edubell360.edubell`, easy to fat-finger
  when the EAS/Apple account is itself named `edubell360`) before the first successful
  submission; a rejected/never-attached submission can still have its bundle ID
  corrected in place, but don't rely on that.

The Inbox tab (`(app)/(tabs)/inbox.tsx`) and the async upload confirmation screen
(`(app)/documents/[id]/uploaded.tsx`) both replaced what used to force the parent onto
the polling Processing Status screen (`(app)/documents/[id]/status.tsx`, still used for
in-flight/failed documents opened from Inbox) immediately after every upload/paste —
the backend pipeline was already fully async; only the mobile UX made it feel
synchronous. `DOCUMENT_STATUS_COPY`/`DOCUMENT_STATUS_ICON` (`src/utils/
document-status-labels.ts`) are shared between the two status-rendering screens so they
never drift on what a given `DocumentStatus` is called or looks like.

## Conventions

- Business rules referenced in code comments (e.g. "Business Rule 14") map to the
  15 numbered business rules in the original spec — grep the codebase for "Business Rule
  N" before assuming a rule isn't already enforced somewhere.
- Every provider module ships both a working dev implementation and a code-complete but
  credential-gated real-vendor implementation — "mock everything for now" is a standing
  project decision, not a shortcut to fill in later on a whim. `FcmApnsPushProvider`
  (push notifications), `CloudflareR2Provider`/`R2StorageClient` (object storage), and
  `PostgresQueueProvider`/`HttpPollingQueueClient` (queue) are the deliberate exceptions,
  built as real implementations — see their own sections above before assuming "real
  vendor code" always means "not yet done." (The latter two were also *cost-reduction*
  cutovers off paid/fixed-cost Azure services, not just feature requests — see README
  §37's 2026-09-23 entry.)
- Avoid backticks inside `git commit -m "..."` messages in this shell — they get
  interpreted as command substitution and silently truncate the commit message (the
  commit still succeeds with the mangled message; not worth amending after the fact, but
  worth avoiding).
