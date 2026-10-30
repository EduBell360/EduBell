import { Inject, Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { DocumentStatus } from "@edubell/shared-types";
import { PrismaService } from "../database/prisma.service";
import { QUEUE_NAMES, QUEUE_PROVIDER, type QueueProvider } from "../providers/queue/queue-provider.interface";

interface DocumentScanCompletedPayload {
  documentId: string;
  accountId: string;
  scanResult: "CLEAN" | "INFECTED" | "FAILED";
  storageKeyProcessing?: string;
  mimeType?: string;
  pageCount?: number | null;
  reason?: string;
}

/// Part 17 proved the round trip; Part 18 makes it do real work. The worker
/// never touches Postgres itself (Decision D4), so this listener is the only
/// place a scan verdict becomes a Document status transition:
/// QUARANTINED/SCANNING -> READY_FOR_PROCESSING (clean, enqueues the next
/// stage) or REJECTED/FAILED. Never trusts the payload's accountId for
/// authorization (this is an internal queue message from our own worker,
/// not user input) — it's only used to build the next stage's enqueue.
@Injectable()
export class DocumentScanCompletionListener implements OnModuleInit {
  private readonly logger = new Logger(DocumentScanCompletionListener.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(QUEUE_PROVIDER) private readonly queue: QueueProvider,
  ) {}

  onModuleInit(): void {
    this.queue.subscribe<DocumentScanCompletedPayload>(QUEUE_NAMES.DOCUMENT_SCAN_COMPLETED, async (message) => {
      await this.handle(message.body);
    });
  }

  private async handle(payload: DocumentScanCompletedPayload): Promise<void> {
    // Captured at the top of the handler, not derived from any worker-side
    // timing we don't have — this is "when our side started acting on the
    // message," which is the only clock this service actually owns.
    const startedAt = new Date();

    const document = await this.prisma.document.findUnique({ where: { id: payload.documentId } });
    if (!document) {
      this.logger.warn(`Received scan completion for unknown document ${payload.documentId} — ignoring.`);
      return;
    }

    // Idempotency (spec §54): a redelivered message (queue retry, worker
    // crash after publish-but-before-ack, etc.) must not be applied twice.
    // Once the document has moved past the scan stage, a second delivery is
    // a no-op rather than clobbering whatever happened since.
    if (document.status !== DocumentStatus.QUARANTINED && document.status !== DocumentStatus.SCANNING) {
      this.logger.warn(
        `Document ${payload.documentId} is already past the scan stage (status=${document.status}) — ignoring duplicate scan completion.`,
      );
      return;
    }

    // Idempotency guard for the SCAN-stage DocumentProcessingJob row itself
    // (spec §54), mirroring BusinessRulesService.handleProcessCompleted's
    // own per-stage idempotency check: a redelivered message that somehow
    // reaches this far (e.g. re-processed within the same still-QUARANTINED
    // window) must not create a second SCAN row for this document.
    const existingScanJob = await this.prisma.documentProcessingJob.findFirst({
      where: { documentId: document.id, stage: "SCAN" },
    });

    if (payload.scanResult === "INFECTED") {
      const rejectionReason = payload.reason ?? "Malware was detected in this file.";
      await this.prisma.document.update({
        where: { id: document.id },
        data: { status: DocumentStatus.REJECTED, rejectionReason },
      });
      await this.recordScanJob(existingScanJob, document.id, "FAILED", rejectionReason, startedAt);
      return;
    }

    if (payload.scanResult === "FAILED") {
      const rejectionReason = payload.reason ?? "The security scan could not be completed.";
      await this.prisma.document.update({
        where: { id: document.id },
        data: { status: DocumentStatus.FAILED, rejectionReason },
      });
      await this.recordScanJob(existingScanJob, document.id, "FAILED", rejectionReason, startedAt);
      return;
    }

    if (!payload.storageKeyProcessing || !payload.mimeType) {
      this.logger.error(`Document ${payload.documentId} scan reported CLEAN but is missing storageKeyProcessing/mimeType — marking FAILED.`);
      const rejectionReason = "The security scan completed but produced no usable output.";
      await this.prisma.document.update({
        where: { id: document.id },
        data: { status: DocumentStatus.FAILED, rejectionReason },
      });
      await this.recordScanJob(existingScanJob, document.id, "FAILED", rejectionReason, startedAt);
      return;
    }

    await this.prisma.document.update({
      where: { id: document.id },
      data: {
        status: DocumentStatus.READY_FOR_PROCESSING,
        storageKeyProcessing: payload.storageKeyProcessing,
        ...(payload.pageCount != null ? { pageCount: payload.pageCount } : {}),
      },
    });
    await this.recordScanJob(existingScanJob, document.id, "COMPLETED", null, startedAt);

    // Real production bug found via a live multi-grade exam datesheet: the
    // AI reliably extracts grade info into an event's title when it notices
    // one, but doesn't reliably notice one for every candidate — a table
    // cell with no obviously-grade-labeled title fell back to "the only
    // child on the account" regardless of which column it actually came
    // from, even after child-matcher.ts started rejecting clearly-mismatched
    // titles. Telling the model up front which grades this account's
    // children are actually in lets it scope extraction itself, rather than
    // depending on it to consistently self-report a signal after the fact.
    const children = await this.prisma.child.findMany({
      where: { accountId: document.accountId, deletedAt: null },
      select: { firstName: true, grade: true },
    });

    await this.queue.enqueue(QUEUE_NAMES.DOCUMENT_PROCESS_REQUESTED, {
      documentId: document.id,
      accountId: payload.accountId,
      storageKeyProcessing: payload.storageKeyProcessing,
      mimeType: payload.mimeType,
      children: children.map((child) => ({ firstName: child.firstName, grade: child.grade })),
    });

    // Mirrors DocumentsService.upload()'s QUARANTINED -> (enqueue) -> SCANNING
    // pattern: READY_FOR_PROCESSING is set above as the accurate momentary
    // state, then immediately advanced to PROCESSING now that the next
    // stage has actually been dispatched.
    await this.prisma.document.update({ where: { id: document.id }, data: { status: DocumentStatus.PROCESSING } });
  }

  /// One row per document for the SCAN stage (spec §54 idempotency,
  /// mirrored from BusinessRulesService's own per-stage writes) — `existing`
  /// is whatever the caller already looked up via `documentProcessingJob
  /// .findFirst({ documentId, stage: "SCAN" })` before branching, so a
  /// redelivered message that reaches this point a second time is a no-op
  /// here rather than a duplicate row.
  private async recordScanJob(
    existing: unknown,
    documentId: string,
    status: "COMPLETED" | "FAILED",
    errorMessage: string | null,
    startedAt: Date,
  ): Promise<void> {
    if (existing) return;
    await this.prisma.documentProcessingJob.create({
      data: {
        documentId,
        stage: "SCAN",
        attemptCount: 1,
        status,
        errorMessage,
        startedAt,
        completedAt: new Date(),
      },
    });
  }
}
