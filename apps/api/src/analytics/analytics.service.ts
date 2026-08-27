import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { SchedulerRegistry } from "@nestjs/schedule";
import { CronJob } from "cron";
import { AccountStatus, ChildStatus, ConfidenceOutcome, CreatedByType, DocumentStatus, EventType, NotificationChannel, NotificationJobStatus } from "@edubell/shared-types";
import { AppConfigService } from "../config/app-config.service";
import { PrismaService } from "../database/prisma.service";
import type {
  AggregateMetricsDto,
  AggregateMetricsResponseDto,
  AiQualitySnapshotDto,
  EventsByGradeMetricsDto,
  NotificationChannelSnapshotDto,
  UsagePerUserMetricsDto,
} from "./dto/aggregate-metrics.dto";

const SNAPSHOT_CRON_NAME = "analytics-daily-snapshot";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

/// Same stage list AdminAiQualityService's funnel/failure-rate endpoints
/// use — kept as an independent constant rather than a shared import so
/// this module (and its own AnalyticsDailySnapshot history) doesn't take a
/// compile-time dependency on the admin/ tree for one literal array.
const AI_QUALITY_STAGE_ORDER = ["SCAN", "OCR", "AI_EXTRACT", "CHILD_MATCH", "BUSINESS_RULES"] as const;

/// Separates PII from analytics (spec §44-45, §47: "Separate PII from
/// analytics") — every method here reads only counts, grouped at most by an
/// enum value, never a name/phone/email/document. `computeCurrentMetrics()`
/// backs both the admin dashboard's live tiles (AdminService) and the daily
/// snapshot this service writes to `AnalyticsDailySnapshot` for trend data —
/// one aggregation implementation, two consumers, so the numbers can never
/// drift between "right now" and "as of the last snapshot".
@Injectable()
export class AnalyticsService implements OnModuleInit {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly scheduler: SchedulerRegistry,
  ) {}

  onModuleInit(): void {
    const job = new CronJob(this.config.get("ANALYTICS_SNAPSHOT_CRON"), () => {
      this.recordDailySnapshot().catch((error) => this.logger.error("Daily analytics snapshot failed", error));
    });
    this.scheduler.addCronJob(SNAPSHOT_CRON_NAME, job);
    job.start();
    this.logger.log(`Registered cron "${SNAPSHOT_CRON_NAME}" (${this.config.get("ANALYTICS_SNAPSHOT_CRON")}).`);
  }

  async computeCurrentMetrics(): Promise<AggregateMetricsDto> {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - THIRTY_DAYS_MS);
    const sevenDaysAgo = new Date(now.getTime() - SEVEN_DAYS_MS);

    const [accountsTotal, accountsActive, accountsDeletedRecently, childrenTotal, childrenActive] = await Promise.all([
      this.prisma.account.count(),
      this.prisma.account.count({ where: { status: AccountStatus.ACTIVE, deletedAt: null } }),
      this.prisma.account.count({ where: { status: AccountStatus.DELETED, deletedAt: { gt: thirtyDaysAgo } } }),
      this.prisma.child.count(),
      this.prisma.child.count({ where: { status: ChildStatus.ACTIVE, deletedAt: null } }),
    ]);

    const documentsByStatus = await this.countByEnum(DocumentStatus, (status) => this.prisma.document.count({ where: { status } }));
    const eventsByType = await this.countByEnum(EventType, (eventType) => this.prisma.event.count({ where: { eventType } }));
    const eventsByConfidenceOutcome = await this.countByEnum(ConfidenceOutcome, (confidenceOutcome) =>
      this.prisma.event.count({ where: { confidenceOutcome } }),
    );

    const [notificationsSent, notificationsFailed] = await Promise.all([
      this.prisma.notificationJob.count({ where: { status: NotificationJobStatus.SENT, createdAt: { gt: sevenDaysAgo } } }),
      this.prisma.notificationJob.count({ where: { status: NotificationJobStatus.FAILED, createdAt: { gt: sevenDaysAgo } } }),
    ]);

    const notificationsByChannel = await this.computeNotificationChannelMetrics();
    const aiQuality = await this.computeAiQualityMetrics();

    return {
      accounts: { total: accountsTotal, active: accountsActive, deletedLast30Days: accountsDeletedRecently },
      children: { total: childrenTotal, active: childrenActive },
      documentsByStatus,
      eventsByType,
      eventsByConfidenceOutcome,
      notifications: { sentLast7Days: notificationsSent, failedLast7Days: notificationsFailed, byChannel: notificationsByChannel },
      aiQuality,
      generatedAt: now,
    };
  }

  /// Folds Notifications' (Phase 4, Module 6) per-channel breakdown into the
  /// shared aggregate blob — same "fold into the read-model, don't fork it"
  /// pattern Phase 3 established for `computeAiQualityMetrics()` — so the
  /// AnalyticsDailySnapshot cron carries per-channel sent/failed/scheduled/
  /// skipped trend history over time, not just the pre-existing
  /// all-channels sentLast7Days/failedLast7Days pair (kept unchanged above
  /// for backward compatibility with existing consumers).
  private async computeNotificationChannelMetrics(): Promise<NotificationChannelSnapshotDto[]> {
    const grouped = (await this.prisma.notificationJob.groupBy({
      by: ["channel", "status"],
      _count: true,
    })) as unknown as Array<{ channel: string; status: string; _count: number }>;

    return Object.values(NotificationChannel).map((channel) => {
      const rows = grouped.filter((row) => row.channel === channel);
      const countFor = (status: string) => rows.find((row) => row.status === status)?._count ?? 0;
      return {
        channel,
        sent: countFor(NotificationJobStatus.SENT),
        failed: countFor(NotificationJobStatus.FAILED),
        scheduled: countFor(NotificationJobStatus.SCHEDULED),
        skipped: countFor(NotificationJobStatus.SKIPPED),
      };
    });
  }

  /// Folds AI Quality's own read side (Phase 3, Module 5) into the shared
  /// aggregate blob — "fold into the read-model, don't fork it" — so this
  /// service's own AnalyticsDailySnapshot cron carries AI-quality trend
  /// history over time too, not just live numbers. Kept intentionally
  /// compact: per-stage funnel counts + one overall correction rate, not
  /// the full parent-correction example list (that stays a live-only,
  /// on-demand read via AdminAiQualityService.getParentCorrectionRate).
  private async computeAiQualityMetrics(): Promise<AiQualitySnapshotDto> {
    const grouped = await this.prisma.documentProcessingJob.groupBy({
      by: ["stage", "status"],
      _count: true,
    });

    const funnel: Record<string, { completed: number; failed: number; skipped: number }> = {};
    for (const stage of AI_QUALITY_STAGE_ORDER) {
      const rows = (grouped as unknown as Array<{ stage: string; status: string; _count: number }>).filter((row) => row.stage === stage);
      const countFor = (status: string) => rows.find((row) => row.status === status)?._count ?? 0;
      funnel[stage] = { completed: countFor("COMPLETED"), failed: countFor("FAILED"), skipped: countFor("SKIPPED") };
    }

    const [systemCreated, parentCorrected] = await Promise.all([
      this.prisma.event.count({ where: { createdBy: CreatedByType.SYSTEM } }),
      this.prisma.event.count({ where: { createdBy: CreatedByType.SYSTEM, updatedBy: CreatedByType.PARENT } }),
    ]);

    return {
      funnel,
      parentCorrectionRate: systemCreated > 0 ? parentCorrected / systemCreated : 0,
    };
  }

  /// Upserted by snapshotDate (one row per calendar day) rather than
  /// inserted unconditionally, so a redelivered/duplicate cron tick — or a
  /// manual re-run for today — overwrites today's row instead of creating a
  /// second one for the same date.
  async recordDailySnapshot(): Promise<void> {
    const metrics = await this.computeCurrentMetrics();
    const snapshotDate = new Date();
    snapshotDate.setHours(0, 0, 0, 0);

    const existing = await this.prisma.analyticsDailySnapshot.findUnique({ where: { snapshotDate } });
    if (existing) {
      await this.prisma.analyticsDailySnapshot.update({ where: { snapshotDate }, data: { metrics: metrics as never } });
    } else {
      await this.prisma.analyticsDailySnapshot.create({ data: { snapshotDate, metrics: metrics as never } });
    }
  }

  async getAggregateMetrics(days = 30): Promise<AggregateMetricsResponseDto> {
    const current = await this.computeCurrentMetrics();
    const history = await this.prisma.analyticsDailySnapshot.findMany({ orderBy: { snapshotDate: "desc" } });
    return {
      current,
      history: history.slice(0, days).map((row) => ({ snapshotDate: row.snapshotDate, metrics: row.metrics as unknown as AggregateMetricsDto })),
    };
  }

  /// Phase 4, Module 7 — events grouped by Child.grade (no grade on Event
  /// itself, so this needs a join). Given "millions of users" scale, uses a
  /// raw grouped-count query rather than pulling every child+event row into
  /// Node — the query itself lives in `queryEventCountsByGrade`, kept as its
  /// own thin, separately-testable private method (mirrors
  /// AdminUsersService.searchAccountIdsByDisplayName's precedent: a raw-SQL
  /// call can't be exercised against FakePrismaService's normal Prisma-shape
  /// fakes, so isolating it lets a unit test mock/spy on `$queryRaw`
  /// directly instead).
  async computeEventsByGradeMetrics(): Promise<EventsByGradeMetricsDto> {
    const rows = await this.queryEventCountsByGrade();
    return {
      grades: rows.map((row) => ({ grade: row.grade, eventCount: Number(row.eventCount) })),
      generatedAt: new Date(),
    };
  }

  private async queryEventCountsByGrade(): Promise<Array<{ grade: string | null; eventCount: number | bigint }>> {
    return this.prisma.$queryRaw<Array<{ grade: string | null; eventCount: number | bigint }>>`
      SELECT children.grade AS "grade", COUNT(events.id)::int AS "eventCount"
      FROM events
      JOIN children ON children.id = events.child_id
      WHERE events.deleted_at IS NULL AND children.deleted_at IS NULL
      GROUP BY children.grade
      ORDER BY children.grade ASC NULLS LAST
    `;
  }

  /// Phase 4, Module 7 — average documents/events per account. Aggregate
  /// only (spec §44-45) — never a per-account list, that's Module 2's job.
  /// Medians are intentionally not attempted this pass (see
  /// UsagePerUserMetricsDto's doc comment). Non-deleted accounts only, to
  /// match every other per-account denominator this service already uses
  /// (e.g. `accountsActive` above).
  async computeUsagePerUserMetrics(): Promise<UsagePerUserMetricsDto> {
    const [accountCount, documentCount, eventCount] = await Promise.all([
      this.prisma.account.count({ where: { deletedAt: null } }),
      this.prisma.document.count(),
      this.prisma.event.count(),
    ]);

    return {
      avgDocumentsPerAccount: accountCount > 0 ? documentCount / accountCount : 0,
      avgEventsPerAccount: accountCount > 0 ? eventCount / accountCount : 0,
      accountCount,
      generatedAt: new Date(),
    };
  }

  private async countByEnum<E extends Record<string, string>>(
    values: E,
    counter: (value: E[keyof E]) => Promise<number>,
  ): Promise<Record<string, number>> {
    const result: Record<string, number> = {};
    for (const value of Object.values(values)) {
      result[value] = await counter(value as E[keyof E]);
    }
    return result;
  }
}
