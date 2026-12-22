import { Injectable } from "@nestjs/common";
import { NotificationChannel } from "@edubell/shared-types";
import { PrismaService } from "../../database/prisma.service";
import type { Paginated } from "../dto/pagination.dto";
import {
  type AdminNotificationChannelMetricsDto,
  type AdminNotificationJobSearchQueryDto,
  type AdminNotificationJobSummaryDto,
  type AdminNotificationMetricsDto,
  type AdminNotificationPayloadSummaryDto,
  type AdminNotificationPreferenceAggregateDto,
  type AdminNotificationPreferenceBreakdownDto,
  type AdminNotificationQueryDto,
} from "./dto/admin-notifications.dto";

interface ChannelStatusGroup {
  channel: string;
  status: string;
  _count: number;
}

interface PreferenceGroup {
  channel: string;
  enabled: boolean;
  _count: number;
}

interface WeeklySummaryGroup {
  weeklySummaryOptIn: boolean;
  _count: number;
}

interface NotificationJobRow {
  id: string;
  accountId: string;
  channel: string;
  status: string;
  scheduledFor: Date;
  sentAt: Date | null;
  errorMessage: string | null;
  payloadSnapshot: unknown;
}

/// Notifications (Phase 4, Module 6) — read-only over NotificationJob/
/// NotificationPreference. Every method here is aggregate- or
/// summary-shaped (spec §44-45): getMetrics/getPreferenceAggregate never
/// return a per-account row, and findJobs derives only a small
/// `payloadSummary` from each job's raw `payloadSnapshot` rather than ever
/// returning that JSON blob directly (see AdminNotificationJobSummaryDto's
/// doc comment for exactly which fields payloadSnapshot's two known shapes
/// support extracting).
@Injectable()
export class AdminNotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async getMetrics(query: AdminNotificationQueryDto): Promise<AdminNotificationMetricsDto> {
    const where = this.dateRangeWhere(query, "createdAt");
    const grouped = (await this.prisma.notificationJob.groupBy({
      by: ["channel", "status"],
      where,
      _count: true,
    })) as unknown as ChannelStatusGroup[];

    const channels: AdminNotificationChannelMetricsDto[] = Object.values(NotificationChannel).map((channel) => {
      const rows = grouped.filter((group) => group.channel === channel);
      const byStatus: Record<string, number> = {};
      let total = 0;
      for (const row of rows) {
        byStatus[row.status] = row._count;
        total += row._count;
      }
      return { channel, byStatus, total };
    });

    return { channels, generatedAt: new Date() };
  }

  async findJobs(query: AdminNotificationJobSearchQueryDto): Promise<Paginated<AdminNotificationJobSummaryDto>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const where: Record<string, unknown> = {};
    if (query.channel) where.channel = query.channel;
    if (query.status) where.status = query.status;
    if (query.accountId) where.accountId = query.accountId;
    if (query.scheduledFrom || query.scheduledTo) {
      where.scheduledFor = {
        ...(query.scheduledFrom ? { gt: new Date(query.scheduledFrom) } : {}),
        ...(query.scheduledTo ? { lt: new Date(query.scheduledTo) } : {}),
      };
    }

    const [total, jobs] = await Promise.all([
      this.prisma.notificationJob.count({ where }),
      this.prisma.notificationJob.findMany({
        where,
        orderBy: { scheduledFor: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      items: (jobs as unknown as NotificationJobRow[]).map((job) => this.toJobSummaryDto(job)),
      total,
      page,
      pageSize,
    };
  }

  async getPreferenceAggregate(): Promise<AdminNotificationPreferenceAggregateDto> {
    const [preferenceGroups, weeklySummaryGroups] = await Promise.all([
      this.prisma.notificationPreference.groupBy({
        by: ["channel", "enabled"],
        _count: true,
      }) as unknown as Promise<PreferenceGroup[]>,
      this.prisma.notificationPreference.groupBy({
        by: ["weeklySummaryOptIn"],
        _count: true,
      }) as unknown as Promise<WeeklySummaryGroup[]>,
    ]);

    const breakdown = this.toPreferenceBreakdown(preferenceGroups);

    const optedIn = weeklySummaryGroups.find((group) => group.weeklySummaryOptIn === true)?._count ?? 0;
    const optedOut = weeklySummaryGroups.find((group) => group.weeklySummaryOptIn === false)?._count ?? 0;

    return { breakdown, weeklySummaryOptIn: { optedIn, optedOut } };
  }

  /// Folds per-channel rows into one row per channel with enabled/disabled
  /// counts, rather than leaving `enabled` as its own group-by key producing
  /// two separate rows per channel. `eventType` is always `null` now — the
  /// per-event-type preference column was dropped (never actually used by
  /// any call site) — kept on the DTO only for API-compat with EduBell-Admin.
  private toPreferenceBreakdown(groups: PreferenceGroup[]): AdminNotificationPreferenceBreakdownDto[] {
    const byChannel = new Map<string, AdminNotificationPreferenceBreakdownDto>();
    for (const group of groups) {
      const existing = byChannel.get(group.channel) ?? {
        channel: group.channel as NotificationChannel,
        eventType: null,
        enabledCount: 0,
        disabledCount: 0,
      };
      if (group.enabled) existing.enabledCount += group._count;
      else existing.disabledCount += group._count;
      byChannel.set(group.channel, existing);
    }
    return [...byChannel.values()];
  }

  private toJobSummaryDto(job: NotificationJobRow): AdminNotificationJobSummaryDto {
    return {
      id: job.id,
      accountId: job.accountId,
      channel: job.channel as NotificationChannel,
      status: job.status as never,
      scheduledFor: job.scheduledFor,
      sentAt: job.sentAt,
      errorMessage: job.errorMessage,
      payloadSummary: this.derivePayloadSummary(job),
    };
  }

  /// Never returns the raw `payloadSnapshot` JSON — only the two fields the
  /// admin UI actually needs. Push-reminder jobs (NotificationsService.
  /// processReminders) store `{title, eventId}`, so `title` maps cleanly to
  /// `eventTitle`; weekly-summary jobs (sendWeeklySummary) store
  /// `{text, eventCount}`, which has no single event title to extract, so
  /// `eventTitle` is simply omitted for those rather than guessed at.
  private derivePayloadSummary(job: NotificationJobRow): AdminNotificationPayloadSummaryDto {
    const snapshot = job.payloadSnapshot as Record<string, unknown> | null | undefined;
    const eventTitle = snapshot && typeof snapshot.title === "string" ? snapshot.title : undefined;
    return eventTitle !== undefined ? { eventTitle, scheduledFor: job.scheduledFor } : { scheduledFor: job.scheduledFor };
  }

  /// Same `gt`/`lt` (exclusive) convention as every other admin search DTO
  /// in this codebase (e.g. AiQualityQueryDto, AdminEventSearchQueryDto) and
  /// FakePrismaService's own range-matching support.
  private dateRangeWhere(query: AdminNotificationQueryDto, field: string): Record<string, unknown> {
    if (!query.from && !query.to) return {};
    return {
      [field]: {
        ...(query.from ? { gt: new Date(query.from) } : {}),
        ...(query.to ? { lt: new Date(query.to) } : {}),
      },
    };
  }
}
