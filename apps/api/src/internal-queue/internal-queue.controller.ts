import { Body, Controller, Get, HttpCode, HttpStatus, NotFoundException, Param, Post, Res, UseGuards } from "@nestjs/common";
import { SkipThrottle } from "@nestjs/throttler";
import type { Response } from "express";
import { Public } from "../auth/decorators/public.decorator";
import { PostgresQueueProvider } from "../providers/queue/postgres-queue.provider";
import { QUEUE_NAMES } from "../providers/queue/queue-provider.interface";
import { InternalWorkerAuthGuard } from "./internal-worker-auth.guard";

// The two queues the API enqueues *for the worker* to consume — poll/complete/fail
// only ever make sense for these. Rejecting anything else outright, rather
// than trusting the :queueName path param, matches this codebase's "never
// trust client input" convention even though the worker is a semi-trusted
// internal caller, not an end user.
const WORKER_POLLABLE_QUEUES: string[] = [QUEUE_NAMES.DOCUMENT_SCAN_REQUESTED, QUEUE_NAMES.DOCUMENT_PROCESS_REQUESTED];

// The reverse direction: the two queues the *worker* enqueues for the API's
// own in-process PostgresQueueProvider.subscribe() to pick up. Kept as a
// separate allowlist from WORKER_POLLABLE_QUEUES rather than one combined
// list — a queue is either something the worker polls or something it
// publishes to, never both, and conflating them would let the worker poll
// a queue meant for the API's own consumers or vice versa.
const WORKER_PUBLISHABLE_QUEUES: string[] = [QUEUE_NAMES.DOCUMENT_SCAN_COMPLETED, QUEUE_NAMES.DOCUMENT_PROCESS_COMPLETED];

interface PolledMessageDto {
  id: string;
  payload: unknown;
  attemptCount: number;
}

/// HTTP surface the Python worker uses for both queue directions (cost-
/// reduction cutover off Azure Service Bus): polling its two worker-bound
/// queues, and publishing completion messages back for the two API-bound
/// ones. Decision D4 (worker has no Postgres access at all) still holds:
/// this controller is the *only* thing that ever queries the
/// queue_messages table on the worker's behalf — the worker itself only
/// ever calls these endpoints, never the database directly. Every route is
/// @Public() (opted out of the global JwtAuthGuard, which expects a parent
/// session) and instead guarded by InternalWorkerAuthGuard's shared-secret check.
@Controller("internal/queue")
@Public()
@UseGuards(InternalWorkerAuthGuard)
// The global rate limit (20 req/min by default, packages/config's
// RATE_LIMIT_MAX/TTL) is tuned for a single parent's app usage — a 500ms
// poll loop across even one queue blows through that immediately, and
// rate-limiting service-to-service polling makes no sense here anyway.
@SkipThrottle()
export class InternalQueueController {
  constructor(private readonly queue: PostgresQueueProvider) {}

  @Get(":queueName/poll")
  async poll(@Param("queueName") queueName: string, @Res({ passthrough: true }) res: Response): Promise<PolledMessageDto | undefined> {
    this.assertOneOf(queueName, WORKER_POLLABLE_QUEUES);
    const claimed = await this.queue.claimNext(queueName);
    if (!claimed) {
      res.status(HttpStatus.NO_CONTENT);
      return undefined;
    }
    return { id: claimed.id, payload: claimed.payload, attemptCount: claimed.attemptCount };
  }

  @Post(":queueName/:messageId/complete")
  @HttpCode(HttpStatus.NO_CONTENT)
  async complete(@Param("queueName") queueName: string, @Param("messageId") messageId: string): Promise<void> {
    this.assertOneOf(queueName, WORKER_POLLABLE_QUEUES);
    await this.queue.complete(messageId);
  }

  @Post(":queueName/:messageId/fail")
  @HttpCode(HttpStatus.NO_CONTENT)
  async fail(@Param("queueName") queueName: string, @Param("messageId") messageId: string): Promise<void> {
    this.assertOneOf(queueName, WORKER_POLLABLE_QUEUES);
    await this.queue.fail(messageId);
  }

  @Post(":queueName/enqueue")
  @HttpCode(HttpStatus.NO_CONTENT)
  async enqueue(@Param("queueName") queueName: string, @Body() payload: unknown): Promise<void> {
    this.assertOneOf(queueName, WORKER_PUBLISHABLE_QUEUES);
    await this.queue.enqueue(queueName, payload);
  }

  private assertOneOf(queueName: string, allowed: string[]): void {
    if (!allowed.includes(queueName)) {
      throw new NotFoundException(`"${queueName}" is not valid for this operation.`);
    }
  }
}
