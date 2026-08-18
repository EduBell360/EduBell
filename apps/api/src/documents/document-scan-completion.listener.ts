import { Inject, Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { QUEUE_NAMES, QUEUE_PROVIDER, type QueueProvider } from "../providers/queue/queue-provider.interface";

interface DocumentScanCompletedPayload {
  documentId: string;
  scanResult: string;
}

/// Part 17: proves NestJS can observe the far side of the round trip
/// DocumentsService.upload() starts — Node enqueues DOCUMENT_SCAN_REQUESTED,
/// the Python worker picks it up and republishes DOCUMENT_SCAN_COMPLETED
/// (still a no-op scan), and this subscriber logs receipt to close the
/// Node -> Queue -> Python -> Queue -> Node loop end to end. Deliberately
/// does nothing to the Document row yet — Part 18 replaces this log with
/// the real ClamAV-scan-result status transition (QUARANTINED ->
/// READY_FOR_PROCESSING or REJECTED).
@Injectable()
export class DocumentScanCompletionListener implements OnModuleInit {
  private readonly logger = new Logger(DocumentScanCompletionListener.name);

  constructor(@Inject(QUEUE_PROVIDER) private readonly queue: QueueProvider) {}

  onModuleInit(): void {
    this.queue.subscribe<DocumentScanCompletedPayload>(QUEUE_NAMES.DOCUMENT_SCAN_COMPLETED, async (message) => {
      this.logger.log(
        `Received document.scan.completed for document ${message.body.documentId} ` +
          `(scanResult=${message.body.scanResult}) — no action taken yet, see Part 18.`,
      );
    });
  }
}
