# EduBell360 Document Workflow — V1.1

Status: **Current.** Replaces V1.0, which stays in this folder unchanged as a record.
Date: 2 January 2027

**How to use this file.** This is the source of truth for the document workflow. The code
must do what it says. To change behaviour, change this file in the same pull request as the
code. If the two disagree, treat it as a bug: fix the code, or correct this file if the file
is wrong.

- **Part A (§1–§6)** is V1.0 in full. Lines starting **V1.1:** mark what has changed since.
- **Part B (§7–§16)** is what was added on 1 and 2 January 2027. Where the two parts
  differ, Part B wins.

| | V1.0 | V1.1 |
|---|---|---|
| Backend | [EduBell #15](https://github.com/EduBell360/EduBell/pull/15) | EduBell [#16](https://github.com/EduBell360/EduBell/pull/16), [#17](https://github.com/EduBell360/EduBell/pull/17), [#18](https://github.com/EduBell360/EduBell/pull/18), [#19](https://github.com/EduBell360/EduBell/pull/19), [#20](https://github.com/EduBell360/EduBell/pull/20), [#21](https://github.com/EduBell360/EduBell/pull/21), [#22](https://github.com/EduBell360/EduBell/pull/22) |
| Mobile | [EduBell-Mobile #1](https://github.com/EduBell360/EduBell-Mobile/pull/1) | [EduBell-Mobile #2](https://github.com/EduBell360/EduBell-Mobile/pull/2) |

---

# Part A: V1.0

**V1.0 header, as written:**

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

> **V1.1:** That constraint applied to the move onto the new model only. It is finished, and
> the app has since been redesigned (§13).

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
   > **V1.1:** Still true for a single event. Whole documents can now be deleted too (§10).
4. **Reprocess button.** `status.tsx`'s `POST /documents/:id/reprocess` had no
   equivalent. → Added `POST /uploads/:id/retry`, re-enqueuing the same upload without a
   new file, reusing the same enqueue logic `confirmUpload()` already used.
   > **V1.1:** The button now reads "Read it again".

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
  > **V1.1 correction:** the database column is nullable text, not a database enum. The 15
  > values are enforced when the AI result is parsed and when the API receives a request.
- `FamilyItem.location` — nullable string.
- `CanonicalItem.category` — same enum, so cross-family-reuse candidates carry it too.
  > **V1.1 correction:** also a text column, same 15 values.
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

> **V1.1:** Three routes were added: `DELETE /uploads/:id`,
> `POST /family-items/assign-child` and `POST /family-items/review`. See §7 for the full
> current list.

`POST /family-items`'s `CreateFamilyItemDto` accepts `childId` (nullable UUID),
`itemType`, `category`, `title`, `dateStart`/`dateEnd`/`time`, `requirements`,
`parentAction`, `details`, `location` — ownership of `childId` is verified against the
caller's own account (resolved server-side via `@CurrentAccount()`, never trusted from
the request body, per the repo's standing Business Rule 14 convention) before the row is
created.

> **V1.1:** `requirements` and `parentAction` were listed here but the API rejected them.
> It accepts and saves them as of V1.1. The app's own form doesn't ask for them yet.

`DELETE /family-items/:id` sets `deletedAt`; every list/find query across
`family-items.service.ts` filters `deletedAt: null`, so a deleted item cannot leak back
into any view. Ownership failure returns `NotFoundException`, not `ForbiddenException`
(same convention as the rest of the repo).

`POST /uploads/:id/retry` reuses `confirmUpload()`'s exact enqueue call (not a
duplicate implementation) and only allows retry from `status === FAILED`.

> **V1.1:** It also needs the original file or text to still be stored. Once the nightly
> clean-up has removed it, the API asks for a new upload.

`UploadResponseDto.originalFilename` is populated from the stored `Upload` row, not a
placeholder.

**Extraction pipeline**: `document-extraction-schema.ts`, `prompts/extraction-prompt.ts`,
`claude-document-ai.provider.ts`, and `bedrock-document-ai.provider.ts` were all extended
so the AI extraction step emits a `category` per candidate item (mapped from the same
15-value taxonomy), and `upload-extraction.listener.ts`/`canonical-reuse.service.ts`
carry that value through to the created `FamilyItem`/`CanonicalItem` row — traced
end-to-end from AI response to DB write.

> **V1.1:** `category` is empty when the AI can't place an item in one of the 15. Extraction
> doesn't fill `location`; only a parent can.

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
  > **V1.1:** Approve and reject now use `POST /family-items/review` and no longer ask for a
  > reason. Merge, report and all three question types work as before. See §9.
- `app/(app)/documents/[id]/status.tsx` / `uploaded.tsx`: point at `GET /uploads/:id`,
  show `originalFilename`; "Reprocess" → `POST /uploads/:id/retry`.
- `app/(app)/(tabs)/inbox.tsx`, `history.tsx`, `list.tsx`, `monthly.tsx` and their
  supporting components (`InboxDocumentRow.tsx`, `DateGroupedEventList.tsx`,
  `EventCard.tsx`, `WeekEventCard.tsx`, `MonthGridCalendar.tsx`, `MonthlyPieView.tsx`):
  all source from `/family-items`/`/uploads` now; filtering/grouping/color-coding keys
  off `category` with the same 15-value taxonomy, icons, and colors as before
  (`event-type-meta.ts`, `event-type-labels.ts`, `event-filters.ts`,
  `event-grouping.ts`, `event-sort.ts`).
  > **V1.1:** The pie chart is still in the code but hidden. A month summary replaced it
  > (§13).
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

> **V1.1:** Partly closed. Uploading, sharing and reviewing have been used on a real iPhone
> through TestFlight, which also confirms the SHA-256 format. §16 lists what is still open.

---

# Part B: V1.1

## 7. API routes

The full list for this workflow. Every route needs a signed-in parent. Anything belonging to
another family returns 404, never 403.

| Method | Route | Since | What it does |
|---|---|---|---|
| GET | `/uploads` | before V1.0 | The family's documents, newest first, without deleted ones |
| GET | `/uploads/:id` | before V1.0 | One document |
| POST | `/uploads/request` | before V1.0 | Start a file upload; accepts `childIdHint` |
| POST | `/uploads/:id/confirm` | before V1.0 | Check the file and queue it for reading |
| POST | `/uploads/text` | before V1.0 | Pasted text; accepts `childIdHint` **since V1.1** |
| POST | `/uploads/:id/retry` | V1.0 | Read a failed document again |
| POST | `/uploads/:id/split` | before V1.0 | Take a document out of its group |
| **DELETE** | **`/uploads/:id`** | **V1.1** | Delete a document (§10). Returns 204 |
| GET | `/family-items` | before V1.0 | All events, or one document's with `?uploadId=` |
| GET | `/family-items/:id` | before V1.0 | One event |
| POST | `/family-items` | V1.0 | Add an event by hand |
| PATCH | `/family-items/:id` | before V1.0 | Edit an event |
| DELETE | `/family-items/:id` | V1.0 | Delete an event |
| **POST** | **`/family-items/assign-child`** | **V1.1** | Set one child on several events (§8) |
| **POST** | **`/family-items/review`** | **V1.1** | Approve or reject several events (§9) |
| POST | `/family-items/:id/confirm` | before V1.0 | Approve one event. Kept for older app versions |
| POST | `/family-items/:id/reject` | before V1.0 | Reject one event with a reason. Kept for older app versions |
| POST | `/family-items/:id/merge` | before V1.0 | Merge a duplicate into another event |
| POST | `/family-items/:id/report-reuse` | before V1.0 | Report an event shared from another family |
| GET | `/review-questions` | before V1.0 | The family's open questions |
| PATCH | `/review-questions/:id` | before V1.0 | Answer a question |

V1.1 needed no database migration. Old app versions stay on phones, so these routes must
keep working for them.

## 8. Choosing the child

**When uploading.** Add event and the share screen ask "Who is this for?" when the family has
more than one child. The choices are each child, or "Match by grade". With one child, the app
sends that child without asking. The choice travels as `childIdHint` and is never sent to the
AI.

**How each event gets its child**, in this order:

1. The event's grade or section matches exactly one child: it goes to that child, even if the
   parent picked another.
2. The event names a grade, and the picked child's grade is a different one: the app asks.
3. Otherwise it goes to the picked child. This includes whole-school events and section
   names EduBell doesn't know yet.

With no child picked, a whole-school event has no child and belongs to the whole family.
Anything unclear becomes a question. EduBell never guesses.

**Sending the same file again with a child picked** gives that child the events still waiting
for review that have no child and no open question. Approved events are never changed.

**During review.** The parent can select several events and set one child on all of them
(`assign-child`, 1 to 200 events).

- It answers their open "which child" and "which section" questions. A missing date is still
  asked.
- It doesn't approve anything. The selection stays, so Approve is the next tap.
- If any event or the child belongs to another family, nothing changes.

**Everywhere else.** An event that has a child shows the child's first name on Home, Timeline,
Calendar, Summary, History, the review list and Event details.

## 9. Reviewing events

`POST /family-items/review` takes `itemIds` (1 to 200) and `decision` (`approve` or
`reject`). If any event belongs to another family, nothing changes.

| Event is now | Approve | Reject |
|---|---|---|
| Waiting for review | Approved | Rejected, with the reason "Not relevant" |
| Waiting, with an open question | Left as it is | Rejected |
| Rejected | Approved | Left as it is |
| Merged into another event | Left as it is | Left as it is |
| Approved | Left as it is | Left as it is |

**The review screen:**

- One row per event, looking like every other event (section 13). Tap a row for its location
  and details. Rejected events and those waiting for an answer don't open, so the row shows
  up to three lines of these.
- Swipe right to approve, left to reject. Each row also has buttons for both.
- **Approve all** and **Reject all** ask first. With events selected, the buttons act on the
  selection and show its size, such as "Approve 3".
- Answering an event's question also approves it.
- "When is this?" saves the day the parent picked, as a date in India. A time is saved only if
  the parent picks one; otherwise any time the circular gave is kept.
- Approved and rejected events stay listed under their own headings. A rejected event can
  still be approved.

**The Inbox** keeps every document until the parent deletes it. Each row shows how many events
wait for review, or how many were approved and rejected.

## 10. Deleting documents and uploading them again

**Deleting a document** (swipe left in the Inbox, or the bin on the document's screens) asks
first, then:

- Removes its events that are waiting or rejected.
- **Keeps approved events**, because they are the parent's calendar.
- Deletes the stored file and any pasted text.
- Keeps the database row, marked deleted, with its content hash released so the same file can
  be uploaded again.

If the document is deleted while it is being read, no events are created. A deleted document
still counts towards the daily limit.

**Uploading the same file or text again:**

| The earlier copy | What happens |
|---|---|
| Is still being uploaded or read | The earlier document is returned |
| Is finished and still has an event, whether waiting, approved or rejected | The earlier document is returned |
| Is finished with no events left, found nothing, was refused or failed | It is removed and the file is read again |

A document whose events were all deleted shows "No events left" and offers **Upload again**.

## 11. Reading documents

- **First reading:** `CLAUDE_MODEL`, default `claude-haiku-5-5`.
- **Second reading:** `CLAUDE_ESCALATION_MODEL`, default `claude-sonnet-5-5`. Used once, when
  the document or any event scores below 0.90 confidence or the first reading asks for it.
- **The tool call is never forced** on the Claude API (`tool_choice: auto`); the instructions
  ask for it. Forcing it made the second model return an error, so every document that needed
  a second reading failed.
- **Reading the same content again** reuses the saved reading instead of paying for a new one:
  the second reading if there was one, otherwise the first.
- If the answer comes back as JSON text instead of a tool call, it is still read. This is what
  lets a local model be used for testing.
- A document with no school events, or whose dates have all passed, ends as `COMPLETED` with
  a reason and no events. Every document that produced events stays `REVIEW_REQUIRED`, even
  after the last one is reviewed; the app works out "reviewed" from the events.

**Limits (defaults):**

| Limit | Value |
|---|---|
| File size | 20 MB |
| PDF length | 10 pages |
| Pasted text | 10 to 20,000 characters |
| Uploads per family | 30 in any 24 hours |
| Uploads treated as one circular | Within 5 minutes of each other |
| Original file kept | 30 days |

**Syllabus and dates:**

- If a document gives a syllabus, portion or chapters for an event, all of it goes into the
  event's details, as written.
- Details are written to be read at a glance: one fact per line, and lists under a heading such
  as "Syllabus:" with one entry per line. They leave out what the event already shows (title,
  subject, date) and the notice's own date.
- Event details shows headings in bold and lists as bullets. Details saved as one paragraph
  before this are split into lines on screen; the saved text is not changed.
- A one-day event has no end date. A rescheduled event takes the new date, and its details
  mention the old one.
- These rules are version `doc-engine-v4` of the AI instructions. Changing the instructions
  needs a new version, or a re-uploaded document gets its old reading back.

**Categories.** The AI picks one from what the document says, or none if nothing clearly fits.
The app shows an event without a category as "Other".

| Category | Used for | Offered on Add and Edit event |
|---|---|---|
| Exam | Any school test, assessment or exam, including a rescheduled one | Yes |
| Olympiad | An olympiad | Yes |
| Homework | Everyday work to do at home | Yes |
| Project | A project, model or exhibit to make | Yes |
| Competition | A debate, quiz, drawing competition and so on | Yes |
| PTM | A parent-teacher meeting, open house or report card collection | Yes |
| School event | Any other function at school | Yes |
| Holiday | School closed | Yes |
| Other | School-related, but none of these | Yes |
| Competitive exam | An entrance, scholarship or talent-search exam by an outside body | No, use Exam |
| Assignment | Set work to hand in by a date | No, use Homework |
| Sports | A sports day, match or trial | No, use School event |
| Field trip | A trip outside school | No, use School event |
| Study activity | A workshop, extra class or reading activity | No, use Other |
| Deadline | A last date that nothing above covers, such as a fee or a form | No, use Other |

An event that already has one of the last six keeps it: Edit event shows that category as well.
The Timeline's Type filter lists all 15.

## 12. Sharing into EduBell, notifications and the sign-in email

**Sharing.** EduBell appears in the share sheet of other apps for one PDF or photo at a time.

- The file uploads straight away, after asking who it is for if there is more than one child.
  The parent then sees the normal Uploaded screen.
- A file shared while signed out, or before setup is finished, uploads once the parent is in.
- The file is kept until the upload succeeds or the parent cancels, so **Try again** works.

**Notifications** say what, when and who:

| Notification | Example | Tapping it opens |
|---|---|---|
| Events ready | "3 events found in January circular.pdf" / "Review them to add them to your calendar." | The document's review screen |
| Reminder | "Maths test" / "Tomorrow, 9:30 AM · Aarav" | The event |
| Deadline | "Trip form" / "Due tomorrow · Diya" | The event |
| Weekly email | Subject: "4 school events in the next 7 days" | Nothing |

A time appears only if the circular gave one. Several pages of one circular send one
"events ready" notification while earlier pages still wait for review.

**Who gets the code.** If the phone or email typed belongs to an account, the code goes only to
that account's own phone and email, whatever else was typed. Signing in never changes an
account's email. A code opens an account only if its phone and email were sent it together.

A new account's code goes only to its email, which proves the email is theirs. The phone number
isn't proved until text messages are switched on. Changing the email in Edit profile takes a
code sent to the new address.

**Families.** Each adult signs in with their own phone and email, and keeps their own
notification settings. Adults in one family share its children, events and documents, and can
all edit them. Each gets their own reminders and weekly summary. Every adult can say what they are to the children: mother, father, grandmother,
grandfather, aunt, uncle, guardian or other. It is one answer for all the children, is optional,
and doesn't change what they can do.

**Inviting and joining.**

- The adult who started the family (the owner) invites others by email, from Profile. Only the
  owner can invite, cancel an invite or remove someone. A family has at most 6 adults,
  counting open invites, and at most 10 invites can be sent in a day.
- An invite lasts 7 days. Inviting the same email again replaces the earlier invite. The email
  gives the owner's name and how to sign in, and no child's name. The app also offers a message
  to share, for example on WhatsApp.
- Only someone signed in with the invited email sees the invitation. If that email was never
  proved with a code, joining takes a code sent to it. Someone new can join instead of adding a
  child.
- An account that already shares a family can't join another. It has to leave, or remove the
  others, first.
- An account with children, events or documents of its own is merged into the family it joins.
- The owner gets an email when someone joins.

**Merging two accounts.** Before anything moves, the person joining sees how many children,
events and documents each account has, and that merging can't be undone.

- A child is suggested as the same when the first name and date of birth match. The person joining
  answers for each one. Nothing is combined without a yes, and there is no default answer. The
  family's details for the child are kept, and blanks are filled from the other account.
- Two events become one when the child, date and title are the same and no other field disagrees.
  Blanks are filled from the other. If the time, place, end date or notes differ, both stay. Notes
  that differ only because one document was read twice don't count. Rejected events and events
  without a date are never combined. An approved event is kept over one waiting for review.
- A document both accounts sent is kept once, with the events from both.
- Merging waits while either account has a document being read. One stuck for over an hour doesn't
  hold it up.
- Everything moves, or nothing does. A record of what moved and what was combined is kept in the
  audit log. Each adult keeps their own login, phone, email and settings.

**Leaving.** Anyone but the owner can leave at any time. Someone who leaves or is removed keeps
their login and loses the family's children, events and documents at once, including any they brought by merging. If the owner deletes
their account, the adult who has had an account the longest becomes the owner and keeps
everything. If no other adult shares the family, its data is deleted with the account.

**Sign-in email.** The code is in the subject and alone on its own line, so Gmail can
recognise it. Gmail decides whether to show "Copy code"; there is no setting for it.

## 13. App design

**Layout**

- Four text sizes only: 24 for page titles, 18 for section titles and the title on Event
  details, 16 for text and event titles, and 13 for small print.
- Spacing on an 8-point grid, plus 4 inside a component.
- Home opens with a full-width hero showing what is next, with soft ambient light behind
  every screen.

**Glass.** Cards, buttons, filters, sheets and the tab bar use Apple's Liquid Glass on iOS 26
and later, and a translucent layer elsewhere.

- The iPhone's own Clear/Tinted and Reduce Transparency settings apply. Never tint glass
  white, which would override them.
- Never put glass on glass, and never fade glass or its parent with `opacity`.

**Events look the same everywhere:** Home (with "Up next"), Timeline, Calendar, Summary, History and
the review list. Each shows the type's icon and the title, then child · type · date, such as
"Ivaan · Holiday · Tue, 26 Jan". An event without a date says "No date". In code this is one
component, `EventCard.tsx`; don't add another for a new screen.

**Home.** "Up next" is the first approved event still ahead, this week or later. An event with
no time counts from the start of its day, so today's all-day events are not "up next". The
list below shows Monday to Sunday of this week.

**Calendar** has three views: Timeline (today onwards), Calendar and Summary. Summary counts
the month's events by week, type and child, and tapping a number shows the events behind it.

**Past events** can be deleted but not edited.

**Editing an event.** Clearing a date or time removes it. Saving without touching the time keeps
the circular's own wording, such as "9:30 AM onwards".

**Fresh data.** Home, Inbox, Calendar and History reload when opened, when pulled down and
when the parent returns to the app.

**Mascot and icon.** The bell mascot fills empty screens. The app icon and splash screen use
the same drawing.

**Forms:**

- Title, Description and Location on Add and Edit event have no example text. Parents read the
  old "Room 4" example as a location taken from the circular.
- On iPhone, the page moves up so the line being typed stays above the keyboard.
- Event details shows a deadline only if it is a different day from the event.

## 14. Loading and errors

| Situation | What the parent sees |
|---|---|
| Opening the app | The ringing bell |
| Opening a screen | A skeleton laid out like that screen |
| Document being read, or shared file uploading | The ringing bell |
| Saving with a button | A small ring spinner inside the button |
| Home, Inbox, Calendar, History or the review list can't load | A message and **Try again**, never an empty list |
| The server can't be reached when opening the app | After 30 seconds, a message with **Try again** and **Log out**. The app keeps trying and opens by itself once the server answers |

Only the server rejecting the session signs a parent out; a slow or missing connection never
does. With Reduce Motion on, the bell and skeletons stay still and the ring spinner shows that
work is going on.

## 15. Checks

Run on 1 and 2 January 2027 against this version of the code:

- API: build and lint clean (0 errors), **321/321** unit tests, **30/30** end-to-end tests
  against a real Postgres database.
- Mobile: typecheck and lint clean; iOS and Android bundles build. The app has no automated
  tests.
- The two copies of `packages/shared-types` are identical.
- iPhone simulator (iOS 27.3): opening, Home, Timeline, Calendar, Summary, Inbox, review,
  approving, reading a document and Event details.

## 16. Known gaps

**The code doesn't do these properly yet. Each needs a decision or a fix.**

1. **The past-event rule is only in the app.** The API still accepts edits to past events.
2. **Documents where nothing was found** say "Reviewed. Approved events are in your calendar."
   above the real reason.
3. **Sending the same pasted text again** ignores a newly picked child. Files handle this.
4. **HEIC photos are refused** after upload, although the app lets parents choose them.
5. **An upload that was interrupted** stays "Received". Sending the file again returns that
   stuck document; deleting it first works.
6. **Event details, Edit event and Notification settings** stay on the skeleton if loading
   fails. So does the document status screen.
7. **Scheduled jobs run on server time (UTC)**, so the Friday 8 PM weekly summary goes out at
   1:30 AM on Saturday in India.

**Not tested yet:**

- Android on a real phone.
- The new notification wording and what tapping opens, on a real phone.
- Reduce Motion, and the iPhone's Clear/Tinted setting.
- The category and syllabus rules in §11 with Claude. They were checked with a local test model.
- Typing in the forms with the keyboard open, on Android.
- The shared event card (§13) on Android.
- The loading screens, and the fixes to dates described in §9 and §13, on a real iPhone.

**Released:** TestFlight build 17 (2 January 2027) has everything here.
