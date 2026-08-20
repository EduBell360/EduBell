import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { SchedulerRegistry } from "@nestjs/schedule";
import { CronJob } from "cron";
import { AccountStatus, ChildStatus, ConfidenceOutcome, DocumentStatus, EventType, NotificationJobStatus } from "@edubell/shared-types";
import { AppConfigService } from "../config/app-config.service";
import { PrismaService } from "../database/prisma.service";
import type { AggregateMetricsDto, AggregateMetricsResponseDto } from "./dto/aggregate-metrics.dto";

const SNAPSHOT_CRON_NAME = "analytics-daily-snapshot";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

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

    return {
      accounts: { total: accountsTotal, active: accountsActive, deletedLast30Days: accountsDeletedRecently },
      children: { total: childrenTotal, active: childrenActive },
      documentsByStatus,
      eventsByType,
      eventsByConfidenceOutcome,
      notifications: { sentLast7Days: notificationsSent, failedLast7Days: notificationsFailed },
      generatedAt: now,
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
