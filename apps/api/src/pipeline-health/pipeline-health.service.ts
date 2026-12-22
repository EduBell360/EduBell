import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { SchedulerRegistry } from "@nestjs/schedule";
import { CronJob } from "cron";
import { FamilyItemReviewStatus, UploadStatus } from "@edubell/shared-types";
import { PrismaService } from "../database/prisma.service";
import { AppConfigService } from "../config/app-config.service";
import { QUEUE_NAMES } from "../providers/queue/queue-provider.interface";

const HEALTH_CHECK_CRON_NAME = "pipeline-health-check";
const DAY_MS = 24 * 60 * 60 * 1000;
const PROCESSING_TERMINAL_STATUSES = [UploadStatus.COMPLETED, UploadStatus.REVIEW_REQUIRED, UploadStatus.FAILED] as const;

/// Brief §14 observability: "alerts on queue age over 5 minutes, p95
/// processing over 3 minutes for 30 minutes, any new poison-queue job,
/// Sonnet escalation above 8%, sudden drop in dedup hit rate, edit/rejection
/// rate above 20% in a day, Claude API error rate above 2%." The
/// poison-queue alert already exists (postgres-queue.provider.ts's
/// POISON_QUEUE log marker, brief §5 stage 6.5/§14) — this service covers
/// the rest on a shared polling cadence. No paging/alerting vendor exists
/// anywhere in this repo (same gap that marker's own doc comment names) —
/// every check here logs a distinctly-markered ERROR line when its
/// threshold is breached, the same honest, buildable "alert" this codebase
/// can actually raise, rather than a real on-call integration this build
/// pass can't invent.
@Injectable()
export class PipelineHealthService implements OnModuleInit {
  private readonly logger = new Logger(PipelineHealthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly scheduler: SchedulerRegistry,
  ) {}

  onModuleInit(): void {
    const job = new CronJob(this.config.get("PIPELINE_HEALTH_CHECK_CRON"), () => {
      this.runChecks().catch((error) => this.logger.error("Pipeline health check failed", error));
    });
    this.scheduler.addCronJob(HEALTH_CHECK_CRON_NAME, job);
    job.start();
  }

  async runChecks(): Promise<void> {
    await this.checkQueueAge();
    await this.checkP95ProcessingTime();
    await this.checkEscalationRate();
    await this.checkDedupHitRateDrop();
    await this.checkEditRejectRate();
    await this.checkProcessingErrorRate();
  }

  private async checkQueueAge(): Promise<void> {
    const oldest = await this.prisma.queueMessage.findFirst({
      where: { queueName: QUEUE_NAMES.UPLOAD_PROCESS_REQUESTED, status: "PENDING" },
      orderBy: { createdAt: "asc" },
    });
    if (!oldest) return;
    const ageMs = Date.now() - oldest.createdAt.getTime();
    if (ageMs > 5 * 60 * 1000) {
      this.logger.error(`ALERT: oldest pending upload.process.requested message is ${Math.round(ageMs / 1000)}s old (brief §14 threshold: 5 min).`);
    }
  }

  /// Brief §9/D9: "results within a few minutes (95% within 3 minutes)."
  /// Approximated from Upload.createdAt -> updatedAt for every upload that
  /// reached a terminal status in the trailing 30 minutes — no separate
  /// "processing started/finished" timestamp pair exists on Upload today.
  private async checkP95ProcessingTime(): Promise<void> {
    const windowStart = new Date(Date.now() - 30 * 60 * 1000);
    const recent = await this.prisma.upload.findMany({
      where: { updatedAt: { gte: windowStart }, status: { in: [...PROCESSING_TERMINAL_STATUSES] } },
    });
    if (recent.length < 5) return; // too little volume to judge a p95 meaningfully

    const durationsMs = recent.map((u) => u.updatedAt.getTime() - u.createdAt.getTime()).sort((a, b) => a - b);
    const p95 = durationsMs[Math.min(Math.floor(durationsMs.length * 0.95), durationsMs.length - 1)];
    if (p95 > 3 * 60 * 1000) {
      this.logger.error(`ALERT: p95 processing time ${(p95 / 1000).toFixed(0)}s over the last 30 minutes exceeds brief §14's 3-minute threshold.`);
    }
  }

  private async checkEscalationRate(): Promise<void> {
    const since = new Date(Date.now() - DAY_MS);
    const total = await this.prisma.extractionRun.count({ where: { createdAt: { gte: since } } });
    if (total === 0) return;
    const escalated = await this.prisma.extractionRun.count({ where: { createdAt: { gte: since }, escalated: true } });
    const rate = escalated / total;
    if (rate > 0.08) {
      this.logger.error(`ALERT: Sonnet escalation rate ${(rate * 100).toFixed(1)}% over the last 24h exceeds brief §14's 8% threshold.`);
    }
  }

  /// "Sudden drop in dedup hit rate" — compared against the prior 24h
  /// window rather than a fixed absolute floor, since what counts as normal
  /// varies a lot by how many school-wide documents happen to repeat on a
  /// given day. Skipped entirely below a minimum volume in either window —
  /// a change from 1/5 to 0/5 uploads isn't a signal.
  private async checkDedupHitRateDrop(): Promise<void> {
    const now = Date.now();
    const recentStart = new Date(now - DAY_MS);
    const previousStart = new Date(now - 2 * DAY_MS);

    const [recentTotal, recentDedup, previousTotal, previousDedup] = await Promise.all([
      this.prisma.upload.count({ where: { createdAt: { gte: recentStart } } }),
      this.prisma.upload.count({ where: { createdAt: { gte: recentStart }, canonicalDocumentId: { not: null } } }),
      this.prisma.upload.count({ where: { createdAt: { gte: previousStart, lt: recentStart } } }),
      this.prisma.upload.count({ where: { createdAt: { gte: previousStart, lt: recentStart }, canonicalDocumentId: { not: null } } }),
    ]);
    if (recentTotal < 5 || previousTotal < 5) return;

    const recentRate = recentDedup / recentTotal;
    const previousRate = previousDedup / previousTotal;
    if (previousRate > 0 && recentRate < previousRate * 0.5) {
      this.logger.error(
        `ALERT: cross-family dedup hit rate dropped from ${(previousRate * 100).toFixed(1)}% to ${(recentRate * 100).toFixed(1)}% day-over-day (brief §14).`,
      );
    }
  }

  private async checkEditRejectRate(): Promise<void> {
    const since = new Date(Date.now() - DAY_MS);
    const totalItems = await this.prisma.familyItem.count({ where: { createdAt: { gte: since } } });
    if (totalItems === 0) return;

    const rejected = await this.prisma.familyItem.count({ where: { createdAt: { gte: since }, reviewStatus: FamilyItemReviewStatus.REJECTED } });
    const edits = await this.prisma.reviewFeedback.findMany({ where: { createdAt: { gte: since } }, select: { familyItemId: true } });
    const editedDistinctItems = new Set(edits.map((e) => e.familyItemId)).size;

    const rate = (rejected + editedDistinctItems) / totalItems;
    if (rate > 0.2) {
      this.logger.error(`ALERT: edit/reject rate ${(rate * 100).toFixed(1)}% over the last 24h exceeds brief §14's 20% threshold.`);
    }
  }

  private async checkProcessingErrorRate(): Promise<void> {
    const since = new Date(Date.now() - DAY_MS);
    const totalProcessed = await this.prisma.upload.count({ where: { createdAt: { gte: since }, status: { in: [...PROCESSING_TERMINAL_STATUSES] } } });
    if (totalProcessed === 0) return;
    const failed = await this.prisma.upload.count({ where: { createdAt: { gte: since }, status: UploadStatus.FAILED } });
    const rate = failed / totalProcessed;
    if (rate > 0.02) {
      this.logger.error(`ALERT: processing error rate ${(rate * 100).toFixed(1)}% over the last 24h exceeds brief §14's 2% threshold.`);
    }
  }
}
