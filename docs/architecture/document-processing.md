# Document Processing Architecture

See the root README's §7 for the sequence diagram. This document covers
the document state machine, idempotency, and failure handling in detail.

## Document status state machine

```mermaid
stateDiagram-v2
    [*] --> QUARANTINED: upload validated, written to quarantine storage
    QUARANTINED --> SCANNING: DOCUMENT_SCAN_REQUESTED enqueued
    SCANNING --> READY_FOR_PROCESSING: scan CLEAN
    READY_FOR_PROCESSING --> PROCESSING: DOCUMENT_PROCESS_REQUESTED enqueued
    SCANNING --> REJECTED: scan INFECTED
    SCANNING --> FAILED: scan itself failed
    PROCESSING --> COMPLETED: all candidates AUTO_ACCEPT
    PROCESSING --> REVIEW_REQUIRED: some candidates need review, or none survived
    PROCESSING --> REJECTED: AI found the document not academically relevant
    PROCESSING --> FAILED: the worker reported a pipeline failure
    REVIEW_REQUIRED --> COMPLETED: parent confirms the last pending candidate
```

`Document.status` is only ever advanced by a queue-message handler
(`DocumentScanCompletionListener`, `DocumentProcessCompletionListener` →
`BusinessRulesService`) or a parent's explicit `POST /events/:id/confirm` —
never optimistically by the upload request itself, which only ever sets
`QUARANTINED` → `SCANNING`.

## Queue topology (Decision D4)

Four topics, defined once in `apps/api/src/providers/queue/
queue-provider.interface.ts` (`QUEUE_NAMES`) and mirrored by convention
(not shared code — Python and Node never share a package) in the worker:

1. `document.scan.requested` — API → worker. Payload: document id,
   account id, quarantine storage key, declared mime type.
2. `document.scan.completed` — worker → API. Payload: scan result
   (`CLEAN`/`INFECTED`/`FAILED`), the new processing-storage key and mime
   type (if clean), page count.
3. `document.process.requested` — API → worker. Payload: document id,
   processing storage key, mime type.
4. `document.process.completed` — worker → API. Payload: OCR confidence,
   `isAcademicallyRelevant`, and an array of schema-validated candidate
   events (title, eventType, date/time/deadline, location, childClues,
   description, sourcePage, confidence).

The worker has no Postgres access at all (Decision D4) — every field in
every payload above is the *entire* contract between the two runtimes.
This is also why the automated e2e suite (`apps/api/test/
critical-flows.e2e-spec.ts`) can meaningfully test this pipeline without
running the actual Python process: it publishes messages 2 and 4 directly
onto the injected `QueueProvider`, using the exact same payload shape the
real worker produces.

## Idempotency (spec §54)

Three independent layers, each guarding a different replay scenario:

1. **Document-level**: `Document(accountId, contentHash)` is a unique
   constraint — a byte-identical re-upload from the same account returns
   the existing document instead of re-entering the pipeline (never
   dedupes across different accounts).
2. **Job-level**: a `DocumentProcessingJob(documentId, stage=
   "BUSINESS_RULES", status="COMPLETED")` row is the actual idempotency
   key for the final stage — checked first, before even fetching the
   `Document`, so a redelivered `DOCUMENT_PROCESS_COMPLETED` message is a
   pure no-op.
3. **Event-level** (defense in depth): before creating an event,
   `BusinessRulesService` checks for an existing `Event` with the same
   `(sourceDocumentId, childId, title)`. `DocumentScanCompletionListener`
   has its own equivalent guard via `Document.status` (a message for a
   document already past the scan stage is ignored).

## Failure handling

A `scanResult: "FAILED"` or `status: "FAILED"` payload moves the document
straight to `FAILED` with a parent-facing (but internal-detail-free)
`rejectionReason`. A document that's relevant and had candidates, but none
of them survived child-matching/confidence checks, lands in
`REVIEW_REQUIRED` with `createdCount === 0` rather than `REJECTED` — the
document genuinely does contain events, the parent should be told to add
them manually, not told "no events found here."

## What's not yet built

An automated retry/backoff policy for a worker-side transient failure
(e.g. a ClamAV connection blip) — today a `FAILED` document requires a
parent to re-upload. A storage-retention purge job that actually deletes
quarantine/processing objects after successful processing (spec §35's
intent is documented; the job itself doesn't exist yet — see
`docs/product/roadmap-phase2.md`).
