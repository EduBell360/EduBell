import { Injectable, Logger } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { EnqueueOptions, QueueMessage, QueueProvider } from "./queue-provider.interface";

type Handler<T = unknown> = (message: QueueMessage<T>) => Promise<void>;

/// Dev-only QueueProvider: an in-process event emitter standing in for the
/// real production queue (user decision: mock everything for now). Good
/// enough to prove the Node ↔ "queue" round trip in Part 1/17; the real
/// cross-process worker hop is exercised once PostgresQueueProvider is
/// activated in staging.
@Injectable()
export class LocalInProcessQueueProvider implements QueueProvider {
  private readonly logger = new Logger(LocalInProcessQueueProvider.name);
  private readonly handlers = new Map<string, Handler[]>();

  async enqueue<T>(queueName: string, payload: T, options?: EnqueueOptions): Promise<void> {
    const message: QueueMessage<T> = {
      id: randomUUID(),
      body: payload,
      attemptCount: 1,
      enqueuedAt: new Date(),
    };

    const deliver = async () => {
      const handlers = this.handlers.get(queueName) ?? [];
      if (handlers.length === 0) {
        this.logger.warn(`No subscriber for queue "${queueName}" — message ${message.id} dropped.`);
        return;
      }
      for (const handler of handlers) {
        await handler(message);
      }
    };

    const deliverSafely = () =>
      deliver().catch((error) => {
        this.logger.error(`Unhandled error delivering queue message ${message.id} on "${queueName}"`, error instanceof Error ? error.stack : String(error));
      });

    if (options?.delaySeconds) {
      setTimeout(() => void deliverSafely(), options.delaySeconds * 1000);
    } else {
      // Deliver asynchronously so enqueue() never blocks the caller's request,
      // matching the "never keep an HTTP request open" requirement (spec §23).
      setImmediate(() => void deliverSafely());
    }
  }

  subscribe<T>(queueName: string, handler: (message: QueueMessage<T>) => Promise<void>): void {
    const existing = this.handlers.get(queueName) ?? [];
    existing.push(handler as Handler);
    this.handlers.set(queueName, existing);
  }

  async ack(queueName: string, messageId: string): Promise<void> {
    this.logger.debug(`ack ${queueName}/${messageId}`);
  }

  async nack(queueName: string, messageId: string, options?: { retry?: boolean }): Promise<void> {
    this.logger.debug(`nack ${queueName}/${messageId} retry=${options?.retry ?? false}`);
  }
}
