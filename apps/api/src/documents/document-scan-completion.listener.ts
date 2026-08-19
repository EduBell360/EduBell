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

    if (payload.scanResult === "INFECTED") {
      await this.prisma.document.update({
        where: { id: document.id },
        data: { status: DocumentStatus.REJECTED, rejectionReason: payload.reason ?? "Malware was detected in this file." },
      });
      return;
    }

    if (payload.scanResult === "FAILED") {
      await this.prisma.document.update({
        where: { id: document.id },
        data: { status: DocumentStatus.FAILED, rejectionReason: payload.reason ?? "The security scan could not be completed." },
      });
      return;
    }

    if (!payload.storageKeyProcessing || !payload.mimeType) {
      this.logger.error(`Document ${payload.documentId} scan reported CLEAN but is missing storageKeyProcessing/mimeType — marking FAILED.`);
      await this.prisma.document.update({
        where: { id: document.id },
        data: { status: DocumentStatus.FAILED, rejectionReason: "The security scan completed but produced no usable output." },
      });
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

    await this.queue.enqueue(QUEUE_NAMES.DOCUMENT_PROCESS_REQUESTED, {
      documentId: document.id,
      accountId: payload.accountId,
      storageKeyProcessing: payload.storageKeyProcessing,
      mimeType: payload.mimeType,
    });

    // Mirrors DocumentsService.upload()'s QUARANTINED -> (enqueue) -> SCANNING
    // pattern: READY_FOR_PROCESSING is set above as the accurate momentary
    // state, then immediately advanced to PROCESSING now that the next
    // stage has actually been dispatched.
    await this.prisma.document.update({ where: { id: document.id }, data: { status: DocumentStatus.PROCESSING } });
  }
}
