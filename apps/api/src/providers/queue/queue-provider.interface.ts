export interface QueueMessage<T = unknown> {
  id: string;
  body: T;
  attemptCount: number;
  enqueuedAt: Date;
}

export interface EnqueueOptions {
  deduplicationKey?: string;
  delaySeconds?: number;
}

/// Business logic depends on this interface only (spec §7). NestJS enqueues
/// document-processing jobs here; the Python worker consumes the equivalent
/// topics via its own native client (Decision D4 — no shared code across
/// runtimes, contract mirrored instead).
export interface QueueProvider {
  enqueue<T>(queueName: string, payload: T, options?: EnqueueOptions): Promise<void>;
  subscribe<T>(queueName: string, handler: (message: QueueMessage<T>) => Promise<void>): void;
  ack(queueName: string, messageId: string): Promise<void>;
  nack(queueName: string, messageId: string, options?: { retry?: boolean }): Promise<void>;
}

export const QUEUE_PROVIDER = Symbol("QUEUE_PROVIDER");

/// Queue/topic names used across the pipeline (spec §23, Decision D4).
export const QUEUE_NAMES = {
  DOCUMENT_SCAN_REQUESTED: "document.scan.requested",
  DOCUMENT_SCAN_COMPLETED: "document.scan.completed",
  DOCUMENT_PROCESS_REQUESTED: "document.process.requested",
  DOCUMENT_PROCESS_COMPLETED: "document.process.completed",
  // Document Engine (brief §5 stages 4-7) — entirely in-process: malware
  // scan, Claude extraction and family_items storage all happen in Node
  // (apps/api/src/uploads), so unlike the queue names above there is no
  // worker-bound HTTP-polling leg for this one; UploadExtractionListener
  // subscribes to it in-process via the same QueueProvider.
  UPLOAD_PROCESS_REQUESTED: "upload.process.requested",
} as const;
