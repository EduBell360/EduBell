# Product Overview

EduBell is a **parent-focused** academic event manager for Indian parents —
not a school management system, not a generic family calendar. It turns
school communications (circulars, PDFs, WhatsApp-forwarded documents,
screenshots) into structured, actionable events for a parent's children.

## Who it's for

An Indian parent of one or more school-age children (preschool through
Grade 12), who currently tracks school communications by memory, WhatsApp
scrollback, or a paper diary, and wants those communications turned into a
reliable list of dates — exam schedules, PTMs, holidays, assignment
deadlines, Olympiad/competitive-exam registrations — without having to
retype anything or trust their own memory of "didn't the circular say
Friday?"

## What it does

1. **Upload** a document (PDF or photo/screenshot) via the mobile app.
2. EduBell **validates** it (real content checks, not just a declared MIME
   type — see `docs/architecture/security.md`), **scans** it for malware,
   **OCRs** it, and **extracts** candidate events (title, type, date/time,
   deadline, location, which child it's for) using an AI model constrained
   to a strict schema — see `docs/architecture/ai-architecture.md`.
3. A deterministic **business-rules layer** (never the AI itself) matches
   each candidate to exactly one of the parent's children, scores its
   confidence, and either **auto-accepts** it as a real event or asks the
   parent to **review** it.
4. Every event always traces back to the document (and page) it came from.
5. Parents can also **manually add/edit/delete** academic events through a
   constrained "Add Academic Event" flow — not a generic calendar entry;
   the event type is restricted to a fixed academic taxonomy.
6. Parents get **push reminders** ahead of each event and an optional
   **weekly WhatsApp/email summary** of the coming week, built
   deterministically (never AI-rewritten) from their children's events.

## What it deliberately is not

- Not a school-management system — schools are minimal, non-authoritative
  reference data (§14 in the master spec); school type/board never gates
  core functionality.
- Not a generic calendar — event types are a fixed academic taxonomy, not
  free-form.
- Not a communication platform — EduBell doesn't ingest WhatsApp/email
  directly (Phase 2, see `docs/product/roadmap-phase2.md`) or let parents
  message each other or the school.
- Not a multi-guardian product yet — `AccountMember` models a single
  primary guardian per account today, with the schema shaped so multi-
  guardian support later needs no migration beyond relaxing one constraint.

## The parent-facing trust model

Two properties matter more than any individual feature: (1) **AI is never
the final authority** — every extracted candidate passes through a
deterministic, independently-testable confidence/child-matching layer
before it can become a real event, and a parent can always see *why* an
event landed where it did (source document, confidence reasons); (2)
**a parent's data is never visible to another parent** — every query in
the API is scoped server-side by the caller's own account id, never a
client-supplied one, and a cross-account access attempt looks identical to
"this doesn't exist" rather than confirming that it does.
