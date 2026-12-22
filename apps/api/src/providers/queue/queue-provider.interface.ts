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

/// Business logic depends on this interface only (spec §7).
export interface QueueProvider {
  enqueue<T>(queueName: string, payload: T, options?: EnqueueOptions): Promise<void>;
  subscribe<T>(queueName: string, handler: (message: QueueMessage<T>) => Promise<void>): void;
  ack(queueName: string, messageId: string): Promise<void>;
  nack(queueName: string, messageId: string, options?: { retry?: boolean }): Promise<void>;
}

export const QUEUE_PROVIDER = Symbol("QUEUE_PROVIDER");

/// Queue/topic names used across the pipeline. Document Engine (brief §5
/// stages 4-7) runs entirely in-process: malware scan, Claude extraction and
/// family_items storage all happen in Node (apps/api/src/uploads) —
/// UploadExtractionListener subscribes to this topic in-process via the
/// same QueueProvider, with no worker-bound HTTP-polling leg (the old
/// Python worker's document.scan.*/document.process.* topics were removed
/// outright alongside it, brief §2/§17).
export const QUEUE_NAMES = {
  UPLOAD_PROCESS_REQUESTED: "upload.process.requested",
} as const;
