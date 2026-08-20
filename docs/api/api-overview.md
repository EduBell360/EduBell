# API Overview

Base URL: `/api/v1` (`app.setGlobalPrefix("api")` + URI versioning,
`apps/api/src/bootstrap.ts`). Full interactive reference: Swagger UI at
`/api/docs` once the API is running (`pnpm --filter api start:dev`).

## Authentication & authorization

Every route requires a valid bearer session by default
(`JwtAuthGuard` as a global `APP_GUARD`) — opt out explicitly with
`@Public()`. A handler resolves the caller's account via
`@CurrentAccount()`, never a client-supplied id (Business Rule 14).
Admin/analytics routes carry an additional `AdminGuard`
(email-allowlist check on the same session). See
`docs/architecture/security.md` for the full flow.

## Module-by-module endpoint reference

| Module | Routes | Notes |
|---|---|---|
| `auth` | `POST /auth/otp/request`, `POST /auth/otp/verify`, `POST /auth/token/refresh`, `POST /auth/social/google`, `POST /auth/social/google/complete` | All `@Public()` — no session exists yet |
| `parents` | `GET/PATCH /parents/me`, `DELETE /parents/me` | Self only; delete = account/data deletion (spec §47) |
| `children` | `GET/POST /children`, `PATCH/DELETE /children/:id` | Soft delete only |
| `schools` | `GET /schools`, `POST /schools` | `POST` is `AdminGuard`-only (Part 30 finding); `GET` open to any parent (non-PII reference data) |
| `documents` | `GET /documents`, `GET /documents/:id`, `POST /documents` (multipart) | `POST` carries a tighter rate limit (10/min) |
| `events` | `GET/POST /events`, `GET/PATCH/DELETE /events/:id`, `POST /events/:id/confirm` | `POST` restricted to manual-entry categories; `confirm` flips a REVIEW_REQUIRED candidate to AUTO_ACCEPT |
| `event-history` | `GET /event-history?eventId=` | Read-only, append-only source table |
| `preferences` | `GET/PATCH /preferences` | Per-account notification preferences |
| `notifications` | `POST /notifications/device-token`, `POST /notifications/reminders/run-now`, `POST /notifications/weekly-summary/send-now` | Manual triggers exist alongside the two cron jobs |
| `consent` | `GET /consent`, `POST /consent/grant`, `POST /consent/withdraw` | `consentType`/`purpose` are free-form strings by design |
| `admin` | `GET /admin/dashboard` | `AdminGuard` |
| `analytics` | `GET /analytics/aggregate?days=N` | `AdminGuard` |

Business-rules processing (child-matching, confidence scoring, candidate →
`Event` persistence) has no HTTP surface at all — it's driven entirely by
internal queue messages from the document-processing pipeline; see
`docs/architecture/document-processing.md`.

## Response shape conventions

- Every controller returns a hand-authored response DTO
  (`dto/*-response.dto.ts`) — never a raw Prisma entity, even when the
  shapes look identical (spec §51).
- Errors are always `{statusCode, message}` (`HttpExceptionFilter`) — an
  unexpected (non-`HttpException`) error always becomes a generic 500 with
  no internal detail in the body.
- List endpoints return a plain array, not a paginated envelope — MVP data
  volumes per account don't warrant pagination yet.

## Versioning strategy

URI versioning (`/api/v1/...`) via `app.enableVersioning({type:
VersioningType.URI, defaultVersion: "1"})`. No `v2` exists yet; the
convention is in place so a genuinely breaking change to any endpoint
never modifies `v1`'s existing contract out from under an already-shipped
mobile build.
