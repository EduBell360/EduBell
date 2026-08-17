# Database Schema

Source of truth: `packages/database/prisma/schema.prisma`. See `erd.md` for
the relationship diagram. This document is the table-by-table reference.

## Conventions

- All primary keys are `uuid` (`gen_random_uuid()` via Prisma's `@default(uuid())`).
- All timestamps are stored in UTC (`timestamptz`); user-local (default
  `Asia/Kolkata`, spec §50) conversion happens at the application layer, never
  hard-coded into the schema.
- Soft-delete: `deletedAt` (nullable) on `accounts`, `children`, `documents`,
  `events`. `event_change_history`, `audit_logs`, `otp_challenges` are
  append-only and never soft-deleted — they're a historical record by design.
- Naming: Prisma models are PascalCase; `@map`/`@@map` translate every field
  and table to `snake_case` in Postgres.

## Tables

| Table | Purpose | Key relationships |
|---|---|---|
| `accounts` | One row per parent (Auth0-backed) | 1—N children, documents, notification_preferences, notification_jobs, consent_records |
| `account_members` | MVP: exactly one row per account; models future multi-guardian (spec §12) without a schema change beyond relaxing `@@unique([accountId, role])` | N—1 accounts |
| `schools` | Minimal reference data (spec §14) — never drives business logic | 1—N children |
| `children` | One row per child; minimized PII (spec §13) | N—1 accounts, N—1 schools (optional), 1—N events |
| `documents` | Uploaded source documents; binaries live in R2, only storage keys here (spec §21) | N—1 accounts, 1—N document_processing_jobs, 1—N events (as source) |
| `document_processing_jobs` | One row per pipeline-stage attempt (SCAN / OCR / AI_EXTRACT / BUSINESS_RULES); tracks retries (spec §54) | N—1 documents |
| `events` | The authoritative structured event record (spec §16, §50) | N—1 children (required), N—1 documents (optional), 1—N event_change_history, 1—N notification_jobs (optional) |
| `event_change_history` | Append-only audit trail of every field change (spec §37, Business Rule 7) | N—1 events |
| `otp_challenges` | Hashed OTP + TTL for the phone-verification flow (Decision D1, D7) — never the raw code | none (keyed by phone number pre-auth) |
| `notification_preferences` | Category-level (`eventType = null`) and event-type-level (spec §43) preferences | N—1 accounts |
| `notification_jobs` | Scheduled/sent push or WhatsApp notifications; `payloadSnapshot` supports idempotent resend (spec §54) | N—1 accounts, N—1 events (optional) |
| `consent_records` | Consent version/purpose/timestamp/status/withdrawal (spec §47) | N—1 accounts |
| `audit_logs` | Generic security/action audit trail, deliberately polymorphic (`entityType`/`entityId`) | none (cuts across all modules) |
| `system_config` | Runtime-tunable key/value config not worth a dedicated env var | none |
| `analytics_daily_snapshots` | Pre-aggregated, de-identified daily metrics for the admin dashboard (spec §44-45) | none (deliberately decoupled from PII tables) |

## Enums

All enum member names are kept identical between this schema and
`packages/shared-types/src/enums.ts` so the TypeScript and database
vocabularies never drift:

`AccountStatus`, `ChildStatus`, `EventType` (the 15-value academic taxonomy,
spec §15), `CreatedByType` (`SYSTEM` | `PARENT` — AI is never a business
actor, spec §16), `InputSourceType`, `OriginType`, `ProcessingMethodType`,
`EventStatus`, `ChangeType`, `DocumentStatus` (the 10-state pipeline
lifecycle, spec §20), `ConfidenceOutcome`, `NotificationChannel`,
`NotificationJobStatus`, `ConsentStatus`.

## Indexing strategy

Indexed: `children.accountId`, `children.schoolId`, `documents.accountId`,
`documents.status`, `events.childId`, `events.startDateTime`,
`events.eventType`, `events.sourceDocumentId`,
`document_processing_jobs.documentId`, `event_change_history.eventId`,
`notification_jobs.accountId`, `notification_jobs.scheduledFor`,
`otp_challenges.phoneNumber`, `audit_logs(entityType, entityId)`. These
mirror the spec's recommended index list (§49) — every foreign key that's
actually queried by, plus date/status fields used for dashboard filtering
and notification scheduling. Not every column is indexed (spec §49
explicitly warns against blindly indexing everything).

## Uniqueness constraints

- `accounts.auth0UserId`, `accounts.phoneNumber` — one Postgres row per
  identity either way.
- `account_members(accountId, role)` — MVP's one-member-per-role constraint.
- `documents(accountId, contentHash)` — duplicate-upload detection scoped
  per account (spec §55); never a global unique constraint, since that would
  let one parent's upload collide with another's (Business Rule 14).
- `notification_preferences(accountId, channel, eventType)` — one
  preference row per (channel, event-type) combination, with `eventType =
  null` representing the category-level default.

## Migration history

- `20260817101405_init_full_schema` (Part 2) — the complete MVP schema
  described above, applied in one migration since the schema had no prior
  production data to preserve.
