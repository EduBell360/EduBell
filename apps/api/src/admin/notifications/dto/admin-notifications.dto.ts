import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsDateString, IsEnum, IsOptional, IsUUID } from "class-validator";
import { NotificationChannel, NotificationJobStatus } from "@edubell/shared-types";
import { PaginationQueryDto } from "../../dto/pagination.dto";

/// One row per (channel, status) combination actually observed on
/// NotificationJob — zero-filled per channel (every NotificationChannel
/// value appears even with 0 jobs) but *not* zero-filled per status, since
/// unlike AI Quality's fixed stage list there's no fixed "every status is
/// always meaningful for every channel" expectation here; a status with 0
/// jobs for a channel simply doesn't appear in that channel's `byStatus` map.
export class AdminNotificationChannelMetricsDto {
  @ApiProperty({ enum: NotificationChannel })
  channel!: NotificationChannel;

  @ApiProperty({ description: "Job counts keyed by NotificationJobStatus (SCHEDULED/SENT/FAILED/SKIPPED)." })
  byStatus!: Record<string, number>;

  @ApiProperty()
  total!: number;
}

/// Aggregate sent/failed/scheduled/skipped counts per NotificationChannel,
/// from a single `groupBy(["channel","status"])` over NotificationJob.
///
/// Known, accepted gap (flagged, not solved this pass): NotificationJob has
/// no field distinguishing a WhatsApp weekly-summary job from any other
/// WhatsApp job (schema.prisma's NotificationJob carries only
/// channel/status/payloadSnapshot/relatedFamilyItemId — no notification
/// "type").
/// Today every WHATSAPP row happens to originate from
/// NotificationsService.sendWeeklySummary (the only WhatsApp send path in
/// the codebase), so the `WHATSAPP` entry in `channels` is *de facto* the
/// weekly-summary breakdown — but that's an artifact of there being exactly
/// one WhatsApp code path today, not a queryable guarantee, so no dedicated
/// `weeklySummary` field is synthesized here. A real breakdown would need a
/// schema change (e.g. a `notificationType`/`category` column) to
/// distinguish notification kinds within a channel after the fact.
export class AdminNotificationMetricsDto {
  @ApiProperty({ type: [AdminNotificationChannelMetricsDto] })
  channels!: AdminNotificationChannelMetricsDto[];

  @ApiProperty()
  generatedAt!: Date;
}

/// Derived from NotificationJob.payloadSnapshot without ever exposing the
/// raw JSON blob — see NotificationsService's two write sites: push-reminder
/// jobs store `{title, familyItemId}` (an `eventTitle` is extractable),
/// while weekly-summary jobs (WHATSAPP/EMAIL) store `{text, itemCount}` (no
/// single item title to extract, so `eventTitle` is omitted for those).
export class AdminNotificationPayloadSummaryDto {
  @ApiPropertyOptional({ nullable: true })
  eventTitle?: string;

  @ApiProperty()
  scheduledFor!: Date;
}

export class AdminNotificationJobSummaryDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ format: "uuid" })
  accountId!: string;

  @ApiProperty({ enum: NotificationChannel })
  channel!: NotificationChannel;

  @ApiProperty({ enum: NotificationJobStatus })
  status!: NotificationJobStatus;

  @ApiProperty()
  scheduledFor!: Date;

  @ApiPropertyOptional({ nullable: true })
  sentAt!: Date | null;

  @ApiPropertyOptional({ nullable: true })
  errorMessage!: string | null;

  @ApiProperty({ type: AdminNotificationPayloadSummaryDto })
  payloadSummary!: AdminNotificationPayloadSummaryDto;
}

export class AdminNotificationJobSearchQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: NotificationChannel })
  @IsOptional()
  @IsEnum(NotificationChannel)
  channel?: NotificationChannel;

  @ApiPropertyOptional({ enum: NotificationJobStatus })
  @IsOptional()
  @IsEnum(NotificationJobStatus)
  status?: NotificationJobStatus;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  accountId?: string;

  @ApiPropertyOptional({ example: "2026-01-01T00:00:00.000Z" })
  @IsOptional()
  @IsDateString()
  scheduledFrom?: string;

  @ApiPropertyOptional({ example: "2026-12-31T23:59:59.000Z" })
  @IsOptional()
  @IsDateString()
  scheduledTo?: string;
}

/// One row per channel observed on NotificationPreference, plus how many
/// accounts have it enabled vs disabled. `eventType` is always `null` now —
/// the per-event-type preference column was dropped from the schema (it was
/// never actually used by any call site) — kept here only for API-compat
/// with EduBell-Admin.
export class AdminNotificationPreferenceBreakdownDto {
  @ApiProperty({ enum: NotificationChannel })
  channel!: NotificationChannel;

  @ApiPropertyOptional({ nullable: true })
  eventType!: string | null;

  @ApiProperty()
  enabledCount!: number;

  @ApiProperty()
  disabledCount!: number;
}

/// Aggregate-only (spec §44-45) — never a per-account list. Counts every
/// NotificationPreference row grouped by (channel, enabled), plus a separate
/// weeklySummaryOptIn true/false tally across all preference rows.
export class AdminNotificationPreferenceAggregateDto {
  @ApiProperty({ type: [AdminNotificationPreferenceBreakdownDto] })
  breakdown!: AdminNotificationPreferenceBreakdownDto[];

  @ApiProperty({ example: { optedIn: 180, optedOut: 12 } })
  weeklySummaryOptIn!: { optedIn: number; optedOut: number };
}

export class AdminNotificationQueryDto {
  @ApiPropertyOptional({ example: "2026-01-01T00:00:00.000Z" })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({ example: "2026-12-31T23:59:59.000Z" })
  @IsOptional()
  @IsDateString()
  to?: string;
}
