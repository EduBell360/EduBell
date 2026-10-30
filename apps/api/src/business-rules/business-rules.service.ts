import { Injectable, Logger } from "@nestjs/common";
import {
  ChangeType,
  ConfidenceOutcome,
  CreatedByType,
  DocumentStatus,
  EventStatus,
  EventType,
  InputSourceType,
  OriginType,
  ProcessingMethodType,
} from "@edubell/shared-types";
import { AppConfigService } from "../config/app-config.service";
import { PrismaService } from "../database/prisma.service";
import { EventHistoryService } from "../event-history/event-history.service";
import { NotificationsService } from "../notifications/notifications.service";
import { matchChild, type ChildLite } from "./child-matcher";
import { routeConfidence, scoreCandidate } from "./confidence-scoring";
import { combineDateAndTime, parseDateOnly } from "./date-helpers";
import type { CandidateEventPayload, DocumentProcessCompletedPayload } from "./document-process-completed.payload";

type CandidateResult = "created" | "skipped";

/// The deterministic layer between AI candidates and persisted Events (spec
/// §21, §27, §31, §32) — the AI worker (Part 19/20) never writes an Event
/// row itself (Business Rule 5: AI is never the final authority). This
/// service does, after independently re-checking every candidate's event
/// type, child assignment, and confidence.
///
/// Every created Event lands as EventStatus.PENDING_REVIEW, never straight
/// to ACTIVE — a parent must explicitly confirm each one
/// (EventsService.confirmReview) before it's a real event anyone sees
/// outside the Review Extracted Events screen. Deliberate scope change from
/// the original confidence-based auto-accept design: ConfidenceOutcome
/// (AUTO_ACCEPT/REVIEW_REQUIRED, still computed and recorded below) no
/// longer gates visibility on its own — ALL non-FAILED candidates require
/// review now; confidenceOutcome is kept only as a historical/audit signal
/// of how confident the original extraction+matching was.
@Injectable()
export class BusinessRulesService {
  private readonly logger = new Logger(BusinessRulesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventHistory: EventHistoryService,
    private readonly config: AppConfigService,
    private readonly notifications: NotificationsService,
  ) {}

  async handleProcessCompleted(payload: DocumentProcessCompletedPayload): Promise<void> {
    const document = await this.prisma.document.findUnique({ where: { id: payload.documentId } });
    if (!document) {
      this.logger.warn(`Received process completion for unknown document ${payload.documentId} — ignoring.`);
      return;
    }
    // Idempotency key (spec §54: "use idempotency keys where appropriate") —
    // deliberately based on the document's *current* status, not "has a
    // BUSINESS_RULES job ever completed for this document." The latter used
    // to be checked first and unconditionally, which correctly rejected a
    // genuine duplicate delivery of the same completion message but also
    // permanently blocked DocumentsService.reprocess() from ever working a
    // second time on the same document — confirmed live (a real reprocess
    // silently no-opped, leaving the document stuck in PROCESSING forever,
    // since this check returned before ever looking at the document's
    // current state). Status-based is strictly more correct: reprocess()
    // puts the document back into SCANNING/PROCESSING before a fresh
    // completion can legitimately arrive, so a message received while the
    // document is in neither state really is stale/duplicate either way.
    if (document.status !== DocumentStatus.PROCESSING && document.status !== DocumentStatus.READY_FOR_PROCESSING) {
      this.logger.warn(
        `Document ${payload.documentId} is already past the process stage (status=${document.status}) — ignoring duplicate completion.`,
      );
      return;
    }

    // Per-stage OCR/AI_EXTRACT rows (spec §54, admin AI-quality pipeline
    // funnel) — written before any of the three outcome branches below,
    // since both stages already ran (successfully or not) by the time this
    // single combined worker message arrives; the worker payload doesn't
    // distinguish which of the two actually failed, so both share
    // payload.status's pass/fail verdict.
    await this.recordOcrAndAiExtractJobs(payload);

    if (payload.status === "FAILED") {
      await this.prisma.document.update({
        where: { id: document.id },
        data: { status: DocumentStatus.FAILED, rejectionReason: payload.reason ?? "Processing could not be completed." },
      });
    } else if (!payload.isAcademicallyRelevant || !payload.events || payload.events.length === 0) {
      // spec §28: "If classified irrelevant: Do not create events. Inform
      // the user. ... Record rejection status."
      await this.prisma.document.update({
        where: { id: document.id },
        data: { status: DocumentStatus.REJECTED, rejectionReason: "No academic events were found in this document." },
      });
    } else {
      await this.processCandidatesAndUpdateStatus(document.id, document.accountId, payload, Boolean(document.rawText));
    }

    await this.recordJobCompleted(payload);
  }

  private async processCandidatesAndUpdateStatus(
    documentId: string,
    accountId: string,
    payload: DocumentProcessCompletedPayload,
    isPastedText: boolean,
  ): Promise<void> {
    const children = await this.prisma.child.findMany({ where: { accountId, deletedAt: null } });
    const ocrConfidence = payload.ocrConfidence ?? 0;

    let createdCount = 0;

    for (const candidate of payload.events ?? []) {
      const result = await this.processCandidate(documentId, accountId, candidate, children, ocrConfidence, isPastedText);
      if (result !== "skipped") createdCount += 1;
    }

    // Every created candidate is PENDING_REVIEW now (see the class-level
    // comment above), so REVIEW_REQUIRED is always the right status the
    // moment there's at least one — COMPLETED only happens later, once the
    // parent has confirmed or removed every pending candidate
    // (EventsService.maybeCompleteDocumentReview).
    const status = DocumentStatus.REVIEW_REQUIRED;
    const rejectionReason =
      createdCount === 0
        ? // Relevant, and the AI found candidates, but none survived child-
          // matching/confidence checks — don't silently mark COMPLETED with
          // nothing to show for it, and don't REJECT either (this document
          // really does contain events; the parent should be told to add them).
          "We found possible events in this document but couldn't confidently extract or assign them — please add them manually."
        : null;

    await this.prisma.document.update({ where: { id: documentId }, data: { status, rejectionReason } });

    // Push nudge (async Inbox feature) — only when there's actually
    // something for the parent to act on. Also fires again on reprocess()'s
    // fresh completion, which is correct: new extraction, new things to
    // review.
    if (createdCount > 0) {
      await this.notifications.notifyDocumentReadyForReview(accountId, documentId, createdCount);
    }
  }

  private async processCandidate(
    documentId: string,
    accountId: string,
    candidate: CandidateEventPayload,
    children: ChildLite[],
    ocrConfidence: number,
    isPastedText: boolean,
  ): Promise<CandidateResult> {
    if (!Object.values(EventType).includes(candidate.eventType as EventType)) {
      this.logger.warn(`Dropping candidate with an unrecognized eventType "${candidate.eventType}" for document ${documentId}.`);
      return "skipped";
    }

    const match = matchChild(candidate.childClues, candidate.title, children);
    if (!match.childId) {
      this.logger.warn(
        `Could not determine a child for candidate "${candidate.title}" on document ${documentId}: ${match.reason} — creating it unassigned for the parent to pick.`,
      );
      // CHILD_MATCH audit tracking (spec, admin AI-quality funnel) — records
      // only the count + reason, never the discarded candidate's own
      // content (title/date/etc.), per the plan's explicit scope carve-out.
      // The candidate itself is NOT skipped below despite this log's
      // "SKIPPED" status name — that name reflects the child-match step
      // specifically, not the candidate as a whole (Business Rule/spec §31:
      // never guess a child, but still surface the event for manual
      // assignment rather than silently discarding it).
      await this.prisma.documentProcessingJob.create({
        data: {
          documentId,
          stage: "CHILD_MATCH",
          attemptCount: 1,
          status: "SKIPPED",
          errorMessage: match.reason,
          startedAt: new Date(),
          completedAt: new Date(),
        },
      });
    }

    // startDateTime defaults to midnight when no startTime is given (a
    // sensible "date-only/all-day event" reading) — but endDateTime must
    // NOT get that same default: defaulting a missing endTime to midnight
    // would put it *before* a same-day startDateTime that does have a
    // time (e.g. start 09:00, no endTime -> end would land at 00:00,
    // chronologically earlier). No endTime means no end datetime at all.
    const startDateTime = combineDateAndTime(candidate.date, candidate.startTime);
    const endDateTime = candidate.endTime ? combineDateAndTime(candidate.date, candidate.endTime) : null;
    const deadline = parseDateOnly(candidate.deadline);
    const hasAnyDate = Boolean(startDateTime || deadline);
    const providedDates = [candidate.date, candidate.deadline].filter((value): value is string => Boolean(value));
    const allProvidedDatesParse = providedDates.every((value) => !Number.isNaN(new Date(value).getTime()));

    const { overall, reasons } = scoreCandidate({
      ocrConfidence,
      aiConfidence: candidate.confidence,
      childMatchConfidence: match.confidence,
      title: candidate.title,
      hasAnyDate,
      allProvidedDatesParse,
    });
    const outcome = routeConfidence(overall, this.config.get("CONFIDENCE_AUTO_ACCEPT_MIN"), this.config.get("CONFIDENCE_REVIEW_MIN"));

    if (outcome === ConfidenceOutcome.FAILED) {
      this.logger.warn(`Candidate "${candidate.title}" for document ${documentId} scored ${overall} (below FAILED threshold) — not creating an event.`);
      return "skipped";
    }

    // Dedup guard (Part 22) — defense in depth beyond the job-level
    // idempotency key in handleProcessCompleted(): a redelivered message
    // for this document must not create a second copy of the same event.
    const existing = await this.prisma.event.findFirst({
      where: { sourceDocumentId: documentId, childId: match.childId, title: candidate.title },
    });
    if (existing) {
      this.logger.warn(`Event "${candidate.title}" already exists for document ${documentId} — skipping duplicate create.`);
      return "created";
    }

    const event = await this.prisma.event.create({
      data: {
        accountId,
        childId: match.childId,
        title: candidate.title,
        eventType: candidate.eventType as EventType,
        startDateTime,
        endDateTime,
        deadline,
        description: candidate.description ?? null,
        location: candidate.location ?? null,
        sourceDocumentId: documentId,
        sourcePageNumber: candidate.sourcePage ?? null,
        extractionConfidence: overall,
        confidenceOutcome: outcome,
        confidenceReasons: [...reasons, match.reason],
        // Provenance quartet (Business Rule 12: never client-settable) —
        // HYBRID because a deterministic rules layer (this service)
        // independently re-checks and gates every AI candidate before it
        // becomes an Event, not pure AI and not pure RULE.
        createdBy: CreatedByType.SYSTEM,
        inputSource: isPastedText ? InputSourceType.PASTED_TEXT : InputSourceType.DOCUMENT_UPLOAD,
        origin: OriginType.UNKNOWN,
        processingMethod: ProcessingMethodType.HYBRID,
        updatedBy: CreatedByType.SYSTEM,
        status: EventStatus.PENDING_REVIEW,
        deletedAt: null,
      },
    });

    await this.eventHistory.record(event.id, CreatedByType.SYSTEM, ChangeType.CREATE, []);
    return "created";
  }

  /// Writes the OCR and AI_EXTRACT DocumentProcessingJob rows (spec, admin
  /// AI-quality funnel) — one call site covering both, since the worker's
  /// combined DOCUMENT_PROCESS_COMPLETED message doesn't distinguish which
  /// of the two stages actually failed, only an overall payload.status.
  /// aiSchemaVersion reuses AI_PROMPT_SCHEMA_VERSION (the same config value
  /// recordJobCompleted's BUSINESS_RULES row already uses below) rather
  /// than inventing a separate version string.
  private async recordOcrAndAiExtractJobs(payload: DocumentProcessCompletedPayload): Promise<void> {
    const status = payload.status === "FAILED" ? "FAILED" : "COMPLETED";
    const errorMessage = status === "FAILED" ? (payload.reason ?? null) : null;
    const now = new Date();

    await this.prisma.documentProcessingJob.create({
      data: {
        documentId: payload.documentId,
        stage: "OCR",
        attemptCount: 1,
        status,
        errorMessage,
        ocrConfidence: payload.ocrConfidence ?? null,
        startedAt: now,
        completedAt: now,
      },
    });

    await this.prisma.documentProcessingJob.create({
      data: {
        documentId: payload.documentId,
        stage: "AI_EXTRACT",
        attemptCount: 1,
        status,
        errorMessage,
        aiModel: payload.aiModel ?? null,
        aiPromptVersion: payload.aiPromptVersion ?? null,
        aiSchemaVersion: this.config.get("AI_PROMPT_SCHEMA_VERSION"),
        startedAt: now,
        completedAt: now,
      },
    });
  }

  private async recordJobCompleted(payload: DocumentProcessCompletedPayload): Promise<void> {
    await this.prisma.documentProcessingJob.create({
      data: {
        documentId: payload.documentId,
        stage: "BUSINESS_RULES",
        attemptCount: 1,
        status: "COMPLETED",
        errorMessage: payload.status === "FAILED" ? (payload.reason ?? null) : null,
        ocrConfidence: payload.ocrConfidence ?? null,
        aiModel: payload.aiModel ?? null,
        aiPromptVersion: payload.aiPromptVersion ?? null,
        aiSchemaVersion: this.config.get("AI_PROMPT_SCHEMA_VERSION"),
        startedAt: new Date(),
        completedAt: new Date(),
      },
    });
  }
}
