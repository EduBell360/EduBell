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
`QUEUE_PROVIDER=local|azure-service-bus`, `OTP_PROVIDER=mock|http`, etc.). Feature modules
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

## Conventions

- Business rules referenced in code comments (e.g. "Business Rule 14") map to the
  15 numbered business rules in the original spec — grep the codebase for "Business Rule
  N" before assuming a rule isn't already enforced somewhere.
- Every provider module ships both a working dev implementation and a code-complete but
  credential-gated real-vendor implementation — "mock everything for now" is a standing
  project decision, not a shortcut to fill in later on a whim.
- Avoid backticks inside `git commit -m "..."` messages in this shell — they get
  interpreted as command substitution and silently truncate the commit message (the
  commit still succeeds with the mangled message; not worth amending after the fact, but
  worth avoiding).
