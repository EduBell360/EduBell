# EduBell360 Document Workflow — V1.0

Status: **Implemented, verified, open for review**
Backend PR: https://github.com/EduBell360/EduBell/pull/15
Mobile PR: https://github.com/EduBell360/EduBell-Mobile/pull/1
Branch (both repos): `Vidhi_dev`

## 1. Context

The Document Engine rebuild (earlier work on `Vidhi_dev`, commits through `4183e44`)
replaced the legacy `Document`/`Event`/`EventChangeHistory`/`BusinessRules` model with
`Upload` → `FamilyItem`/`ReviewQuestion` (plus `CanonicalDocument`/`CanonicalItem` for
cross-family document reuse). `EduBell-Mobile` — split into its own repo on
2026-12-19 — was still built entirely against the old model and was non-functional
against the new backend: its local `packages/shared-types` only exported
`AcademicDocument`/`AcademicEvent`/`EventType`/`DocumentStatus`, and every screen called
the now-deleted `/documents`/`/events` endpoints.

This document records the scope, decisions, and implementation that brought the mobile
app back onto the new model, under one hard constraint set at the start: **UI/UX must
not change.**

## 2. Scope decisions

Four places exist where the new data model has no 1:1 equivalent for an existing mobile
screen. In each case the choice was between changing the UI or adding small, additive,
non-breaking backend surface area — additive backend surface was chosen every time, so
the existing UI and flows stay exactly as they were:

1. **15-value category taxonomy.** The old `EventType` (icon/color pairs in
   `event-type-meta.ts`, used by filters and the pie chart) has no equivalent in
   `FamilyItem.itemType` (5 coarse values: event/deadline/requirement/parent_action/
   holiday). → Added a `category` field to `FamilyItem`/`CanonicalItem` mirroring the
   old taxonomy exactly, byte-for-byte (`FamilyItemCategory`, 15 values — see §3).
2. **Manual event entry.** The typed-in form (`events/add.tsx`) had no backend
   equivalent — every `FamilyItem` had to originate from an `Upload`. → Added
   `POST /family-items` for direct manual creation, marked by `uploadId: null` rather
   than a provenance quartet (that quartet belonged to the deleted `Event` model and
   `FamilyItem` has no equivalent of it).
3. **Hard delete.** The old destructive delete (`events/[id]/index.tsx`, plain "this
   can't be undone" alert, no reason prompt) has no direct new-model equivalent — the
   new model only has `reject` (soft, requires a reason string). → Retained the old
   hard-delete UX exactly (no reason prompt) via a true `DELETE /family-items/:id`,
   implemented underneath as a timestamped soft delete (`deletedAt`) per this repo's
   standing soft-delete convention, filtered out of every list/find query so it behaves
   indistinguishably from a hard delete to the caller.
4. **Reprocess button.** `status.tsx`'s `POST /documents/:id/reprocess` had no
   equivalent. → Added `POST /uploads/:id/retry`, re-enqueuing the same upload without a
   new file, reusing the same enqueue logic `confirmUpload()` already used.

Two further small additive gaps, resolved the same way:
- `UploadResponseDto` had no `originalFilename` (shown on status/uploaded/inbox
  screens) → exposed it (already stored on `Upload`, just not returned).
- `FamilyItem`/`UpdateFamilyItemDto` had no `location` field (`EventForm.tsx` has a
  location input) → added alongside the existing `dateStart`/`dateEnd`/`time` fields.

All of this is additive only — no existing endpoint, DTO field, or mobile screen was
removed or restructured beyond what was needed to point at the new URLs/shapes.

## 3. Backend changes (`apps/api`, `packages/shared-types`, `packages/database`)

**Schema** (`packages/database/prisma/schema.prisma`, migration
`20261223055201_add_family_item_category_location_upload_filename`):
- `FamilyItem.category` — nullable `FamilyItemCategory` enum (15 values: `EXAM`,
  `OLYMPIAD`, `COMPETITIVE_EXAM`, `ASSIGNMENT`, `HOMEWORK`, `PROJECT`, `COMPETITION`,
  `PTM`, `SCHOOL_EVENT`, `SPORTS`, `FIELD_TRIP`, `DEADLINE`, `HOLIDAY`,
  `STUDY_ACTIVITY`, `OTHER_ACADEMIC` — confirmed a byte-for-byte match against the
  deleted legacy `EventType` enum via git history diff).
- `FamilyItem.location` — nullable string.
- `CanonicalItem.category` — same enum, so cross-family-reuse candidates carry it too.
- `FamilyItem.deletedAt` — nullable timestamp (pre-existing field, now actually used by
  the hard-delete endpoint below).

**Endpoints** (`apps/api/src/family-items/family-items.controller.ts`,
`apps/api/src/uploads/uploads.controller.ts` — full current route list, confirmed
against the live controllers):

| Method | Route | Status |
|---|---|---|
| GET | `/family-items` | pre-existing |
| GET | `/family-items/:id` | pre-existing |
| **POST** | **`/family-items`** | **new — manual creation** |
| PATCH | `/family-items/:id` | pre-existing (now also accepts `category`/`location`) |
| **DELETE** | **`/family-items/:id`** | **new — hard-delete-shaped soft delete** |
| POST | `/family-items/:id/confirm` | pre-existing |
| POST | `/family-items/:id/reject` | pre-existing |
| POST | `/family-items/:id/merge` | pre-existing |
| POST | `/family-items/:id/report-reuse` | pre-existing |
| GET | `/review-questions` | pre-existing |
| PATCH | `/review-questions/:id` | pre-existing |
| GET | `/uploads` | pre-existing |
| GET | `/uploads/:id` | pre-existing |
| POST | `/uploads/request` | pre-existing |
| POST | `/uploads/:id/confirm` | pre-existing |
| **POST** | **`/uploads/:id/retry`** | **new — re-enqueue a failed upload** |
| POST | `/uploads/:id/split` | pre-existing |
| POST | `/uploads/text` | pre-existing (paste-text) |

`POST /family-items`'s `CreateFamilyItemDto` accepts `childId` (nullable UUID),
`itemType`, `category`, `title`, `dateStart`/`dateEnd`/`time`, `requirements`,
`parentAction`, `details`, `location` — ownership of `childId` is verified against the
caller's own account (resolved server-side via `@CurrentAccount()`, never trusted from
the request body, per the repo's standing Business Rule 14 convention) before the row is
created.

`DELETE /family-items/:id` sets `deletedAt`; every list/find query across
`family-items.service.ts` filters `deletedAt: null`, so a deleted item cannot leak back
into any view. Ownership failure returns `NotFoundException`, not `ForbiddenException`
(same convention as the rest of the repo).

`POST /uploads/:id/retry` reuses `confirmUpload()`'s exact enqueue call (not a
duplicate implementation) and only allows retry from `status === FAILED`.

`UploadResponseDto.originalFilename` is populated from the stored `Upload` row, not a
placeholder.

**Extraction pipeline**: `document-extraction-schema.ts`, `prompts/extraction-prompt.ts`,
`claude-document-ai.provider.ts`, and `bedrock-document-ai.provider.ts` were all extended
so the AI extraction step emits a `category` per candidate item (mapped from the same
15-value taxonomy), and `upload-extraction.listener.ts`/`canonical-reuse.service.ts`
carry that value through to the created `FamilyItem`/`CanonicalItem` row — traced
end-to-end from AI response to DB write.

## 4. Mobile changes (`EduBell-Mobile` repo)

- `packages/shared-types` (mobile's own local copy, per the repo's documented "drift
  caveat"): `AcademicDocument`/`AcademicEvent`/`EventType`/`DocumentStatus` replaced
  with `Upload`/`FamilyItem`/`ReviewQuestion`/`FamilyItemCategory`/`UploadStatus`,
  confirmed byte-for-byte identical to the backend's updated copy.
- `src/api/upload-document.ts`: rewritten to the two-step SAS flow —
  `POST /uploads/request` → direct PUT to the returned `uploadUrl` →
  `POST /uploads/:id/confirm`, with on-device SHA-256 content-hash computed before the
  request call.
- `app/(app)/documents/[id]/review.tsx` + `src/components/ReviewEventCard.tsx`: now
  read `GET /family-items` / `GET /review-questions`; confirm/reject(reason)/merge POST
  to the matching new routes; all three `ReviewQuestion` types (`CHILD`, `DATE`,
  `SECTION_LABEL`) have working UI, not just the original `CHILD` case. Two genuinely
  new affordances (no UI precedent, out of scope of the "no UI change" constraint since
  nothing existed before to keep unchanged): a merge-suggestion prompt for
  `possibleDuplicateOfId`, and a "report shared item" action for
  `isSharedFromCanonical`, both wired to real `merge`/`report-reuse` calls.
- `app/(app)/documents/[id]/status.tsx` / `uploaded.tsx`: point at `GET /uploads/:id`,
  show `originalFilename`; "Reprocess" → `POST /uploads/:id/retry`.
- `app/(app)/(tabs)/inbox.tsx`, `history.tsx`, `list.tsx`, `monthly.tsx` and their
  supporting components (`InboxDocumentRow.tsx`, `DateGroupedEventList.tsx`,
  `EventCard.tsx`, `WeekEventCard.tsx`, `MonthGridCalendar.tsx`, `MonthlyPieView.tsx`):
  all source from `/family-items`/`/uploads` now; filtering/grouping/color-coding keys
  off `category` with the same 15-value taxonomy, icons, and colors as before
  (`event-type-meta.ts`, `event-type-labels.ts`, `event-filters.ts`,
  `event-grouping.ts`, `event-sort.ts`).
- `app/(app)/events/add.tsx` + `src/components/EventForm.tsx`: manual entry posts to
  `POST /family-items`.
- `app/(app)/events/[id]/index.tsx` + `edit.tsx`: read/update via
  `GET`/`PATCH /family-items/:id`; delete calls `DELETE /family-items/:id` (confirm-alert
  text/behavior unchanged — no reason prompt).
- `src/utils/document-status-labels.ts`: remapped to `UploadStatus`'s actual 8-value
  set.

## 5. Bugs found and fixed during verification

A full DB-to-frontend verification pass (schema → migration → DTOs → service logic →
extraction pipeline → every mobile screen/flow, traced against this document's scope and
the live backend contract) found and fixed:

- **Edit Event was completely broken.** `edit.tsx`'s `PATCH /family-items/:id` included
  an `itemType` field that doesn't exist on `UpdateFamilyItemDto`; the backend's
  `forbidNonWhitelisted` validation pipe rejected the entire request with a 400 on every
  save. Fixed by dropping the field (`category` already carries the same information on
  this DTO).
- **Clearing the location/description field in Edit silently did nothing.** The same
  PATCH sent cleared fields as `undefined` (which omits the key, leaving the old value
  untouched server-side) instead of `null` (which actually clears it). Fixed.
- **A failed delete failed silently.** Event Details' delete handler had no `catch`, so
  a failed `DELETE` left the user on the screen with no feedback. Added an error alert.
- **e2e test isolation gap** (not a product bug): `critical-flows.e2e-spec.ts`'s
  admin-access test registered a fixed literal email (`ADMIN_ALLOWED_EMAILS` is a flat,
  non-pattern env var, so unlike every other identifier in that file it can't be made
  unique per run) — a second consecutive `test:e2e` run against the same persistent dev
  Postgres hit `Account`'s unique email constraint on a leftover row from the prior run.
  Fixed by clearing any same-email account before registering; verified by running the
  full e2e suite twice back-to-back with no failures either time.
- A stale doc comment on `create-family-item.dto.ts` claiming `FamilyItem` carries the
  deleted legacy `Event` model's provenance quartet was corrected.

## 6. Verification results

- Backend: `pnpm -r build` clean. Unit tests: **290/290 pass**. e2e tests
  (`critical-flows.e2e-spec.ts`, real HTTP round trips against real Postgres):
  **28/28 pass**, confirmed stable across two consecutive runs.
- Mobile: `pnpm install` + `pnpm -r build` clean across `shared-types`/`ui`/
  `api-client`/`mobile` (typecheck), `pnpm --filter mobile lint` clean.
- Repo-wide grep confirmed zero remaining references to the deleted
  `AcademicDocument`/`AcademicEvent`/`EventType`/`DocumentStatus` types or to any
  `/documents`/`/events` API route outside of comments.

**Not verifiable without a physical device or simulator** (none available in the
environment this work was done in): whether `expo-file-system`'s SHA-256 digest is
reliably lowercase hex (`RequestUploadDto.contentHash` requires `^[0-9a-f]{64}$`), real
on-device upload/camera/permission behavior, and an actual golden-path click-through
(camera/file/paste upload → review all 3 question types → confirm/edit/reject/merge →
inbox/calendar/history/pie-chart → manual entry → delete → retry-after-failure). This
remains the one open item before V1.0 can be considered fully verified — to be done via
Expo Go on a physical device, or Xcode Simulator once available.
