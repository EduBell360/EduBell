import { Injectable, Logger, type OnModuleDestroy } from "@nestjs/common";
import { promises as fs } from "node:fs";
import * as path from "node:path";
import { randomUUID } from "node:crypto";
import { AppConfigService } from "../../config/app-config.service";
import type { EnqueueOptions, QueueMessage, QueueProvider } from "./queue-provider.interface";

type Handler<T = unknown> = (message: QueueMessage<T>) => Promise<void>;

/// The on-disk shape both this provider and the Python worker's
/// FileQueueClient read/write — see
/// apps/document-worker/src/queue_client/filesystem_queue_client.py.
/// Decision D4: no code shared across the Node/Python boundary, so the
/// contract is this JSON envelope, mirrored by convention on both sides.
interface QueueFileEnvelope {
  id: string;
  body: unknown;
  attemptCount: number;
  enqueuedAt: string;
}

const POLL_INTERVAL_MS = 500;

/// Dev-only QueueProvider backed by the local filesystem instead of an
/// in-process event emitter (see LocalInProcessQueueProvider). Two
/// in-process stand-ins — this app's and the Python worker's own
/// LocalQueueClient — can never see each other's messages, so
/// QUEUE_PROVIDER=local-fs exists specifically to prove a genuine
/// cross-process Node -> Queue -> Python round trip (Part 17) without
/// needing a real Azure Service Bus namespace. Each queue gets its own
/// LOCAL_QUEUE_ROOT/<queueName>/ directory; a message is one JSON file,
/// written via write-then-atomic-rename so a poller never observes a
/// half-written file.
@Injectable()
export class FileSystemQueueProvider implements QueueProvider, OnModuleDestroy {
  private readonly logger = new Logger(FileSystemQueueProvider.name);
  private readonly handlers = new Map<string, Handler[]>();
  // Tracked separately (and set synchronously) from pollTimers below: a
  // second subscribe() for the same queue, called before the first tick's
  // async `finally` has run, must not spin up a second concurrent poll
  // loop for that queue — that would double-process every message.
  private readonly startedQueues = new Set<string>();
  private readonly pollTimers = new Map<string, NodeJS.Timeout>();
  private stopped = false;

  constructor(private readonly config: AppConfigService) {}

  private get root(): string {
    return path.resolve(process.cwd(), this.config.get("LOCAL_QUEUE_ROOT"));
  }

  private queueDir(queueName: string): string {
    return path.join(this.root, queueName);
  }

  async enqueue<T>(queueName: string, payload: T, options?: EnqueueOptions): Promise<void> {
    const envelope: QueueFileEnvelope = {
      id: randomUUID(),
      body: payload,
      attemptCount: 1,
      enqueuedAt: new Date().toISOString(),
    };

    const write = async () => {
      const dir = this.queueDir(queueName);
      await fs.mkdir(dir, { recursive: true });
      const tmpPath = path.join(dir, `.tmp-${envelope.id}.json`);
      const finalPath = path.join(dir, `${Date.now()}-${envelope.id}.json`);
      await fs.writeFile(tmpPath, JSON.stringify(envelope));
      await fs.rename(tmpPath, finalPath);
    };

    if (options?.delaySeconds) {
      setTimeout(() => void write(), options.delaySeconds * 1000);
    } else {
      // Never block the caller's request on the write (mirrors
      // LocalInProcessQueueProvider's setImmediate — spec §23).
      setImmediate(() => void write());
    }
  }

  subscribe<T>(queueName: string, handler: (message: QueueMessage<T>) => Promise<void>): void {
    const existing = this.handlers.get(queueName) ?? [];
    existing.push(handler as Handler);
    this.handlers.set(queueName, existing);
    if (!this.startedQueues.has(queueName)) {
      this.startedQueues.add(queueName);
      this.startPolling(queueName);
    }
  }

  /// Nest calls this on app.close() in production; tests that construct
  /// this provider directly (bypassing Nest's DI lifecycle) should call it
  /// explicitly in afterEach — otherwise the recursive setTimeout chain
  /// below keeps the process alive (each timer is also .unref()'d as a
  /// second line of defense against that).
  onModuleDestroy(): void {
    this.stopped = true;
    for (const timer of this.pollTimers.values()) {
      clearTimeout(timer);
    }
    this.pollTimers.clear();
  }

  private startPolling(queueName: string): void {
    const dir = this.queueDir(queueName);
    const failedDir = path.join(dir, ".failed");

    const tick = async () => {
      try {
        await fs.mkdir(dir, { recursive: true });
        const names = (await fs.readdir(dir))
          .filter((name) => name.endsWith(".json") && !name.startsWith(".tmp-"))
          .sort(); // filenames are `${epochMs}-${id}.json` — lexicographic == chronological

        for (const name of names) {
          const filePath = path.join(dir, name);
          let envelope: QueueFileEnvelope;
          try {
            envelope = JSON.parse(await fs.readFile(filePath, "utf8")) as QueueFileEnvelope;
          } catch {
            continue; // still mid-write, or another process just consumed it — retry next tick
          }

          const message: QueueMessage = {
            id: envelope.id,
            body: envelope.body,
            attemptCount: envelope.attemptCount,
            enqueuedAt: new Date(envelope.enqueuedAt),
          };

          try {
            for (const handler of this.handlers.get(queueName) ?? []) {
              await handler(message);
            }
            await fs.unlink(filePath);
          } catch (error) {
            // No retry/backoff policy yet — that's a real scan/OCR-failure
            // concern for Part 18+. For now a bad message is dead-lettered
            // so it can't wedge the poll loop or be silently reprocessed forever.
            this.logger.error(
              `Handler for "${queueName}" message ${envelope.id} threw — moving to .failed`,
              error instanceof Error ? error.stack : String(error),
            );
            await fs.mkdir(failedDir, { recursive: true });
            await fs.rename(filePath, path.join(failedDir, name)).catch(() => undefined);
          }
        }
      } catch (error) {
        this.logger.error(`Poll of "${queueName}" failed`, error instanceof Error ? error.stack : String(error));
      } finally {
        if (!this.stopped) {
          const timer = setTimeout(() => void tick(), POLL_INTERVAL_MS);
          // Never let this dev-only poll loop keep a process alive by
          // itself (matters most for tests, which construct this provider
          // directly and may not call onModuleDestroy()).
          timer.unref();
          this.pollTimers.set(queueName, timer);
        }
      }
    };

    void tick();
  }

  async ack(queueName: string, messageId: string): Promise<void> {
    // The poll loop above already deletes a message's file the instant its
    // handler resolves — there's no separate manual-ack step for this dev
    // queue (mirrors LocalInProcessQueueProvider's no-op ack/nack).
    this.logger.debug(`ack ${queueName}/${messageId}`);
  }

  async nack(queueName: string, messageId: string, options?: { retry?: boolean }): Promise<void> {
    this.logger.debug(`nack ${queueName}/${messageId} retry=${options?.retry ?? false}`);
  }
}
