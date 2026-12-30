import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { SchedulerRegistry } from "@nestjs/schedule";
import { CronJob } from "cron";
import { AccountStatus, ChildStatus, FamilyItemReviewStatus, NotificationChannel, NotificationJobStatus, UploadStatus } from "@edubell/shared-types";
import { AppConfigService } from "../config/app-config.service";
import { PrismaService } from "../database/prisma.service";
import type {
  AggregateMetricsDto,
  AggregateMetricsResponseDto,
  ExtractionQualitySnapshotDto,
  ItemsByGradeMetricsDto,
  NotificationChannelSnapshotDto,
  UsagePerUserMetricsDto,
} from "./dto/aggregate-metrics.dto";

const SNAPSHOT_CRON_NAME = "analytics-daily-snapshot";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

/// Brief §11's five item_type values — stored as a plain string on
/// FamilyItem (not a DB enum, see FamilyItem.itemType's own doc comment),
/// but the extraction schema (document-extraction-schema.ts) constrains
/// Claude to exactly these — iterated explicitly so every bucket is
/// zero-filled rather than only showing values that happen to exist yet.
const ITEM_TYPES = ["event", "deadline", "requirement", "parent_action", "holiday"] as const;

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

    const uploadsByStatus = await this.countByEnum(UploadStatus, (status) => this.prisma.upload.count({ where: { status } }));
    const itemsByType: Record<string, number> = {};
    for (const itemType of ITEM_TYPES) {
      itemsByType[itemType] = await this.prisma.familyItem.count({ where: { itemType, deletedAt: null } });
    }

    const [notificationsSent, notificationsFailed] = await Promise.all([
      this.prisma.notificationJob.count({ where: { status: NotificationJobStatus.SENT, createdAt: { gt: sevenDaysAgo } } }),
      this.prisma.notificationJob.count({ where: { status: NotificationJobStatus.FAILED, createdAt: { gt: sevenDaysAgo } } }),
    ]);

    const notificationsByChannel = await this.computeNotificationChannelMetrics();
    const extractionQuality = await this.computeExtractionQualityMetrics();

    return {
      accounts: { total: accountsTotal, active: accountsActive, deletedLast30Days: accountsDeletedRecently },
      children: { total: childrenTotal, active: childrenActive },
      uploadsByStatus,
      itemsByType,
      notifications: { sentLast7Days: notificationsSent, failedLast7Days: notificationsFailed, byChannel: notificationsByChannel },
      extractionQuality,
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

  /// Document Engine (brief §14) replacement for the old per-stage AI
  /// Quality funnel — two of the brief's own named observability targets:
  /// Sonnet escalation rate (ExtractionRun.escalated) and parent edit/reject
  /// rate (ReviewFeedback rows / reviewed FamilyItems), computed directly
  /// from the new pipeline's own tables rather than a job-stage funnel that
  /// no longer exists.
  private async computeExtractionQualityMetrics(): Promise<ExtractionQualitySnapshotDto> {
    const [totalRuns, escalatedRuns, reviewedItemsCount, rejectedItemsCount, editedFeedback] = await Promise.all([
      this.prisma.extractionRun.count(),
      this.prisma.extractionRun.count({ where: { escalated: true } }),
      this.prisma.familyItem.count({
        where: { reviewStatus: { in: [FamilyItemReviewStatus.CONFIRMED, FamilyItemReviewStatus.REJECTED] }, deletedAt: null },
      }),
      this.prisma.familyItem.count({ where: { reviewStatus: FamilyItemReviewStatus.REJECTED, deletedAt: null } }),
      this.prisma.reviewFeedback.findMany({ select: { familyItemId: true } }),
    ]);

    // Edited (>=1 ReviewFeedback row) and rejected are counted as two
    // disjoint sets added together, rather than de-duplicated against each
    // other — a rejected item typically has no ReviewFeedback rows at all
    // (reject() doesn't diff fields the way update() does), so this is the
    // simpler, equally-correct form in practice.
    const editedFamilyItemIds = new Set((editedFeedback as Array<{ familyItemId: string }>).map((row) => row.familyItemId));
    const editedOrRejectedItemsCount = editedFamilyItemIds.size + rejectedItemsCount;

    return {
      totalRuns,
      escalatedRuns,
      escalationRate: totalRuns > 0 ? escalatedRuns / totalRuns : 0,
      reviewedItemsCount,
      editedOrRejectedItemsCount,
      editRate: reviewedItemsCount > 0 ? editedOrRejectedItemsCount / reviewedItemsCount : 0,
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

  /// Phase 4, Module 7 — items grouped by Child.grade (no grade on
  /// FamilyItem itself, so this needs a join). Given "millions of users"
  /// scale, uses a raw grouped-count query rather than pulling every
  /// child+item row into Node — the query itself lives in
  /// `queryItemCountsByGrade`, kept as its own thin, separately-testable
  /// private method (mirrors AdminUsersService.searchAccountIdsByDisplayName's
  /// precedent: a raw-SQL call can't be exercised against
  /// FakePrismaService's normal Prisma-shape fakes, so isolating it lets a
  /// unit test mock/spy on `$queryRaw` directly instead).
  async computeItemsByGradeMetrics(): Promise<ItemsByGradeMetricsDto> {
    const rows = await this.queryItemCountsByGrade();
    return {
      grades: rows.map((row) => ({ grade: row.grade, itemCount: Number(row.itemCount) })),
      generatedAt: new Date(),
    };
  }

  private async queryItemCountsByGrade(): Promise<Array<{ grade: string | null; itemCount: number | bigint }>> {
    return this.prisma.$queryRaw<Array<{ grade: string | null; itemCount: number | bigint }>>`
      SELECT children.grade AS "grade", COUNT(family_items.id)::int AS "itemCount"
      FROM family_items
      JOIN children ON children.id = family_items.child_id
      WHERE family_items.deleted_at IS NULL AND children.deleted_at IS NULL
      GROUP BY children.grade
      ORDER BY children.grade ASC NULLS LAST
    `;
  }

  /// Phase 4, Module 7 — average uploads/items per account. Aggregate only
  /// (spec §44-45) — never a per-account list, that's Module 2's job.
  /// Medians are intentionally not attempted this pass (see
  /// UsagePerUserMetricsDto's doc comment). Non-deleted accounts only, to
  /// match every other per-account denominator this service already uses
  /// (e.g. `accountsActive` above).
  async computeUsagePerUserMetrics(): Promise<UsagePerUserMetricsDto> {
    const [accountCount, uploadCount, itemCount] = await Promise.all([
      this.prisma.account.count({ where: { deletedAt: null } }),
      this.prisma.upload.count({ where: { deletedAt: null } }),
      this.prisma.familyItem.count({ where: { deletedAt: null } }),
    ]);

    return {
      avgUploadsPerAccount: accountCount > 0 ? uploadCount / accountCount : 0,
      avgItemsPerAccount: accountCount > 0 ? itemCount / accountCount : 0,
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
