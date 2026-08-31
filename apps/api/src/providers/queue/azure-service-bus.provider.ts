import { Injectable, Logger, type OnModuleDestroy } from "@nestjs/common";
import { ServiceBusClient, type ServiceBusReceiver } from "@azure/service-bus";
import { AppConfigService } from "../../config/app-config.service";
import type { EnqueueOptions, QueueMessage, QueueProvider } from "./queue-provider.interface";

type Handler<T = unknown> = (message: QueueMessage<T>) => Promise<void>;

/// Real Azure Service Bus implementation (spec §6, Phase 2/3 of the Azure
/// production plan — see infrastructure/azure/main.bicep for the 4 queues
/// this provisions, each with maxDeliveryCount=5/lockDuration=1min).
///
/// Completion/failure is handled entirely inside subscribe()'s own message
/// callback — exactly mirroring LocalInProcessQueueProvider's and
/// FileSystemQueueProvider's pattern (neither of which relies on an
/// external ack()/nack() call either; grep confirms nothing in this
/// codebase's production code calls them). A handler that resolves
/// completes the message; a handler that throws abandons it, which lets
/// Service Bus's own maxDeliveryCount setting drive retry-then-dead-letter
/// natively — no bespoke retry/backoff bookkeeping needed here, unlike the
/// filesystem reference client's own admitted gap ("no retry/backoff
/// policy yet").
@Injectable()
export class AzureServiceBusProvider implements QueueProvider, OnModuleDestroy {
  private readonly logger = new Logger(AzureServiceBusProvider.name);
  private client: ServiceBusClient | null = null;
  private readonly receivers = new Map<string, ServiceBusReceiver>();

  constructor(private readonly config: AppConfigService) {}

  private assertConfigured(): void {
    if (!this.config.get("AZURE_SERVICE_BUS_CONNECTION_STRING")) {
      throw new Error(
        "AzureServiceBusProvider selected (QUEUE_PROVIDER=azure-service-bus) but " +
          "AZURE_SERVICE_BUS_CONNECTION_STRING is not set. See .env.example.",
      );
    }
  }

  private getClient(): ServiceBusClient {
    this.assertConfigured();
    if (!this.client) {
      this.client = new ServiceBusClient(this.config.get("AZURE_SERVICE_BUS_CONNECTION_STRING") as string);
    }
    return this.client;
  }

  async enqueue<T>(queueName: string, payload: T, options?: EnqueueOptions): Promise<void> {
    const sender = this.getClient().createSender(queueName);
    try {
      const message = {
        // Buffer, not a plain JS string — confirmed live in staging that
        // @azure/service-bus does NOT send a string `body` as raw UTF-8
        // Data bytes; it re-JSON-encodes the string itself, so a plain
        // `JSON.stringify(payload)` body arrives at the Python worker
        // double-encoded (json.loads() returns a str, not a dict — a real
        // production bug, root-caused by peeking the actual dead-lettered
        // message bytes). Wrapping in Buffer.from() forces the SDK to send
        // it as a raw Data section instead, matching exactly what
        // azure_service_bus_client.py's `_decode_body` already documents
        // and expects ("bytes or Iterable[bytes] for the DATA body type").
        body: Buffer.from(JSON.stringify(payload)),
        // Deduplication requires the queue's own requiresDuplicateDetection
        // setting to be enabled — not currently set in main.bicep, so this
        // is forwarded defensively but has no effect until that's turned on.
        messageId: options?.deduplicationKey,
      };
      if (options?.delaySeconds) {
        // Scheduling is a distinct API from sendMessages, not a field on
        // the message itself.
        await sender.scheduleMessages(message, new Date(Date.now() + options.delaySeconds * 1000));
      } else {
        await sender.sendMessages(message);
      }
    } finally {
      // A sender is cheap to open/close per-call (unlike a receiver, which
      // needs to stay open to keep receiving) — no reason to pool these.
      await sender.close();
    }
  }

  subscribe<T>(queueName: string, handler: (message: QueueMessage<T>) => Promise<void>): void {
    this.assertConfigured();
    if (this.receivers.has(queueName)) {
      // Matches FileSystemQueueProvider's guard: a second subscribe() for
      // the same queue must not spin up a second concurrent receiver,
      // which would double-process every message. Multiple in-process
      // handlers for one queue aren't supported by this provider (none of
      // the real call sites in this codebase register more than one
      // handler per queue name anyway).
      this.logger.warn(`subscribe() called again for "${queueName}" — ignoring, a receiver is already running.`);
      return;
    }

    const receiver = this.getClient().createReceiver(queueName, { receiveMode: "peekLock" });
    this.receivers.set(queueName, receiver);

    receiver.subscribe({
      processMessage: async (sbMessage) => {
        const message: QueueMessage<T> = {
          id: sbMessage.messageId as string,
          // Mirrors enqueue()'s explicit JSON.stringify — this side must
          // always be a Node-produced message (either this API or, for the
          // "completed" queues, the Python worker, which JSON-encodes on
          // its own send for the identical cross-language reason).
          body: JSON.parse(sbMessage.body as string) as T,
          attemptCount: sbMessage.deliveryCount ?? 1,
          enqueuedAt: sbMessage.enqueuedTimeUtc ?? new Date(),
        };
        try {
          await handler(message);
          await receiver.completeMessage(sbMessage);
        } catch (error) {
          // Abandon (not dead-letter directly) — Service Bus itself moves
          // the message to the dead-letter sub-queue once maxDeliveryCount
          // is exhausted (5, per main.bicep), so a single bad message
          // retries a bounded number of times rather than either looping
          // forever or getting permanently dropped on its very first
          // failure.
          this.logger.error(
            `Handler for "${queueName}" message ${message.id} (attempt ${message.attemptCount}) threw — abandoning`,
            error instanceof Error ? error.stack : String(error),
          );
          await receiver.abandonMessage(sbMessage);
        }
      },
      processError: async (args) => {
        this.logger.error(`Receiver error on "${queueName}": ${args.error.message}`, args.error.stack);
      },
    });
  }

  /// No-op, matching LocalInProcessQueueProvider's/FileSystemQueueProvider's
  /// identical no-op ack/nack — real completion/abandonment happens inside
  /// subscribe()'s own processMessage callback above, which has the actual
  /// ServiceBusReceivedMessage object; an external caller only ever has a
  /// bare messageId; see class doc comment.
  async ack(queueName: string, messageId: string): Promise<void> {
    this.logger.debug(`ack ${queueName}/${messageId}`);
  }

  async nack(queueName: string, messageId: string, options?: { retry?: boolean }): Promise<void> {
    this.logger.debug(`nack ${queueName}/${messageId} retry=${options?.retry ?? false}`);
  }

  async onModuleDestroy(): Promise<void> {
    for (const receiver of this.receivers.values()) {
      await receiver.close().catch(() => undefined);
    }
    this.receivers.clear();
    await this.client?.close().catch(() => undefined);
    this.client = null;
  }
}
