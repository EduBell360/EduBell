import { Inject, Injectable, OnModuleInit } from "@nestjs/common";
import { QUEUE_NAMES, QUEUE_PROVIDER, type QueueProvider } from "../providers/queue/queue-provider.interface";
import { BusinessRulesService } from "./business-rules.service";
import type { DocumentProcessCompletedPayload } from "./document-process-completed.payload";

/// Subscribes to the far end of the pipeline DocumentScanCompletionListener
/// (Part 18) starts — the worker's OCR/AI extraction (Part 19/20) publishes
/// here, and BusinessRulesService (Part 21/22) is what actually turns
/// surviving candidates into Event rows.
@Injectable()
export class DocumentProcessCompletionListener implements OnModuleInit {
  constructor(
    private readonly businessRules: BusinessRulesService,
    @Inject(QUEUE_PROVIDER) private readonly queue: QueueProvider,
  ) {}

  onModuleInit(): void {
    this.queue.subscribe<DocumentProcessCompletedPayload>(QUEUE_NAMES.DOCUMENT_PROCESS_COMPLETED, async (message) => {
      await this.businessRules.handleProcessCompleted(message.body);
    });
  }
}
