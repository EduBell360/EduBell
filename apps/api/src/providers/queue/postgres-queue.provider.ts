import { Injectable, Logger, type OnModuleDestroy } from "@nestjs/common";
import { AppConfigService } from "../../config/app-config.service";
import { PrismaService } from "../../database/prisma.service";
import type { EnqueueOptions, QueueMessage, QueueProvider } from "./queue-provider.interface";

type Handler<T = unknown> = (message: QueueMessage<T>) => Promise<void>;

const POLL_INTERVAL_MS = 500;
// Matches Service Bus's own lockDuration ('PT1M') — how long a claimed
// message stays invisible to other pollers before it's considered
// abandoned (e.g. the process crashed mid-handler) and eligible to be
// reclaimed.
const VISIBILITY_TIMEOUT_MS = 60_000;

export interface ClaimedMessage {
  id: string;
  payload: unknown;
  attemptCount: number;
  enqueuedAt: Date;
}

/// Real Postgres-backed queue (cost-reduction cutover off Azure Service
/// Bus, which had a fixed monthly cost regardless of usage — see
/// packages/database/prisma/schema.prisma's QueueMessage model doc
/// comment). Reuses this app's existing Postgres rather than provisioning
/// separate queue infrastructure.
///
/// claimNext()/complete()/fail() are exposed as public methods beyond the
/// QueueProvider interface — apps/api/src/internal-queue/'s HTTP endpoints
/// call them directly (injecting this concrete class, not the QUEUE_PROVIDER
/// token) so the Python worker can poll the two worker-bound queues
/// (document.scan.requested/document.process.requested) over HTTP without
/// ever touching Postgres itself (Decision D4). subscribe() below only
/// ever runs for the two API-bound queues in practice (document.scan.completed/
/// document.process.completed) — nothing in this app subscribes to the
/// worker-bound ones in-process.
///
/// The atomic claim (claimNext) is an optimistic updateMany guarded by the
/// exact row state just read (id + status + attemptCount), not a raw
/// `SELECT ... FOR UPDATE SKIP LOCKED` — Postgres's read-committed
/// isolation makes a losing racer's updateMany simply match zero rows
/// (retried next tick) rather than double-claim, and this composes with
/// FakePrismaService's plain updateMany rather than needing a $queryRaw
/// escape hatch the fake can't express.
@Injectable()
export class PostgresQueueProvider implements QueueProvider, OnModuleDestroy {
  private readonly logger = new Logger(PostgresQueueProvider.name);
  private readonly handlers = new Map<string, Handler[]>();
  private readonly startedQueues = new Set<string>();
  private readonly pollTimers = new Map<string, NodeJS.Timeout>();
  private stopped = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
  ) {}

  async enqueue<T>(queueName: string, payload: T, options?: EnqueueOptions): Promise<void> {
    // deduplicationKey forwarded nowhere — matches AzureServiceBusProvider's
    // own comment: no queue in this app has deduplication actually enabled.
    await this.prisma.queueMessage.create({
      data: {
        queueName,
        payload: payload as object,
        // Explicit rather than relying on the schema's @default — matches
        // this codebase's convention elsewhere (e.g. DocumentProcessingJob's
        // create() calls) since FakePrismaService doesn't simulate
        // schema-level defaults, only what create() is actually given.
        status: "PENDING",
        attemptCount: 0,
        lockedUntil: null,
        availableAt: options?.delaySeconds ? new Date(Date.now() + options.delaySeconds * 1000) : new Date(),
      },
    });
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

  onModuleDestroy(): void {
    this.stopped = true;
    for (const timer of this.pollTimers.values()) {
      clearTimeout(timer);
    }
    this.pollTimers.clear();
  }

  private startPolling(queueName: string): void {
    const tick = async () => {
      try {
        const claimed = await this.claimNext(queueName);
        if (claimed) {
          const message: QueueMessage = {
            id: claimed.id,
            body: claimed.payload,
            attemptCount: claimed.attemptCount,
            enqueuedAt: claimed.enqueuedAt,
          };
          try {
            for (const handler of this.handlers.get(queueName) ?? []) {
              await handler(message);
            }
            await this.complete(claimed.id);
          } catch (error) {
            this.logger.error(
              `Handler for "${queueName}" message ${claimed.id} (attempt ${claimed.attemptCount}) threw`,
              error instanceof Error ? error.stack : String(error),
            );
            await this.fail(claimed.id);
          }
        }
      } catch (error) {
        this.logger.error(`Poll of "${queueName}" failed`, error instanceof Error ? error.stack : String(error));
      } finally {
        if (!this.stopped) {
          const timer = setTimeout(() => void tick(), POLL_INTERVAL_MS);
          timer.unref();
          this.pollTimers.set(queueName, timer);
        }
      }
    };

    void tick();
  }

  /// Atomically claims the oldest available message for a queue — either a
  /// fresh PENDING row, or a PROCESSING one whose visibility timeout
  /// expired (a previous claimant crashed/never completed it). Returns null
  /// if nothing is claimable right now (queue empty, or every candidate
  /// lost the optimistic race to another poller — retried next tick).
  async claimNext(queueName: string): Promise<ClaimedMessage | null> {
    const now = new Date();
    const candidate =
      (await this.prisma.queueMessage.findFirst({
        where: { queueName, status: "PENDING", availableAt: { lte: now } },
        orderBy: { availableAt: "asc" },
      })) ??
      (await this.prisma.queueMessage.findFirst({
        where: { queueName, status: "PROCESSING", lockedUntil: { lt: now } },
        orderBy: { availableAt: "asc" },
      }));
    if (!candidate || candidate.attemptCount >= this.config.get("QUEUE_MAX_DELIVERY_COUNT")) return null;

    const claim = await this.prisma.queueMessage.updateMany({
      where: { id: candidate.id, status: candidate.status, attemptCount: candidate.attemptCount },
      data: {
        status: "PROCESSING",
        lockedUntil: new Date(now.getTime() + VISIBILITY_TIMEOUT_MS),
        attemptCount: { increment: 1 },
      },
    });
    if (claim.count === 0) return null;

    return {
      id: candidate.id,
      payload: candidate.payload,
      attemptCount: candidate.attemptCount + 1,
      enqueuedAt: candidate.createdAt,
    };
  }

  /// Deletes the row outright (mirrors Service Bus's completeMessage() —
  /// no retained history for a successfully processed message).
  async complete(messageId: string): Promise<void> {
    await this.prisma.queueMessage.deleteMany({ where: { id: messageId } });
  }

  /// Releases the message for retry, or dead-letters it (status: "FAILED",
  /// no longer claimable) once maxDeliveryCount is exhausted (brief §14:
  /// "poison queue after 3 attempts, with alert") — mirrors Service Bus's
  /// abandon-until-maxDeliveryCount-then-dead-letter behavior. Looks up the
  /// current attemptCount itself rather than taking it as a parameter —
  /// apps/internal-queue's HTTP endpoint calls this too, and a
  /// caller-supplied attempt count would mean trusting the (already
  /// semi-trusted, but never fully) worker's own bookkeeping over the DB's.
  async fail(messageId: string): Promise<void> {
    const row = await this.prisma.queueMessage.findFirst({ where: { id: messageId } });
    if (!row) return;
    const maxDeliveryCount = this.config.get("QUEUE_MAX_DELIVERY_COUNT");
    if (row.attemptCount >= maxDeliveryCount) {
      // No paging/alerting vendor exists anywhere in this repo today — a
      // distinctly-markered ERROR log is the honest, buildable "alert" this
      // codebase can actually raise; wiring a real on-call integration is an
      // infra decision, not something to invent here.
      this.logger.error(
        `POISON_QUEUE: message ${messageId} on "${row.queueName}" exhausted ${maxDeliveryCount} delivery attempts — dead-lettered.`,
      );
      await this.prisma.queueMessage.updateMany({ where: { id: messageId }, data: { status: "FAILED" } });
    } else {
      await this.prisma.queueMessage.updateMany({ where: { id: messageId }, data: { status: "PENDING", lockedUntil: null } });
    }
  }

  /// No-op — matches every other provider in this app (LocalInProcessQueueProvider,
  /// FileSystemQueueProvider, AzureServiceBusProvider before it): real
  /// completion/failure happens inside the poll tick above, which has the
  /// actual claimed row; an external caller only ever has a bare messageId.
  async ack(queueName: string, messageId: string): Promise<void> {
    this.logger.debug(`ack ${queueName}/${messageId}`);
  }

  async nack(queueName: string, messageId: string, options?: { retry?: boolean }): Promise<void> {
    this.logger.debug(`nack ${queueName}/${messageId} retry=${options?.retry ?? false}`);
  }
}
