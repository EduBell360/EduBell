import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

/// Document Engine (brief §14) extraction-quality signals — replaces the
/// old AI Quality module's per-stage job funnel (SCAN/OCR/AI_EXTRACT/
/// CHILD_MATCH/BUSINESS_RULES), which has no equivalent in the new
/// pipeline: one Claude call per document, at most one Sonnet escalation,
/// no multi-stage job queue. `escalationRate`/`editRate` map directly onto
/// two of brief §14's named observability targets ("Sonnet escalation
/// above 8%", "edit/reject rate above 20% in a day").
export class ExtractionQualitySnapshotDto {
  @ApiProperty()
  totalRuns!: number;

  @ApiProperty()
  escalatedRuns!: number;

  /// escalatedRuns / totalRuns, or 0 when totalRuns is 0.
  @ApiProperty()
  escalationRate!: number;

  @ApiProperty()
  reviewedItemsCount!: number;

  @ApiProperty()
  editedOrRejectedItemsCount!: number;

  /// editedOrRejectedItemsCount / reviewedItemsCount, or 0 when the
  /// denominator is 0.
  @ApiProperty()
  editRate!: number;
}

/// Folds Notifications' own per-channel breakdown (Phase 4, Module 6) into
/// the shared aggregate blob, following the exact "fold into the read-model,
/// don't fork it" pattern Phase 3 established for `aiQuality` — so
/// AnalyticsDailySnapshot's daily cron carries per-channel notification
/// trend history too, not just the pre-existing sent/failed-last-7-days pair.
export class NotificationChannelSnapshotDto {
  @ApiProperty({ example: "PUSH" })
  channel!: string;

  @ApiProperty()
  sent!: number;

  @ApiProperty()
  failed!: number;

  @ApiProperty()
  scheduled!: number;

  @ApiProperty()
  skipped!: number;
}

/// Every field here is a de-identified count (spec §44-45: "never expose
/// parent phone numbers, child names, or raw documents"). No id, name,
/// phone number, email, or document/event title ever appears in this
/// response — only aggregate numbers, grouped at most by an enum value.
export class AggregateMetricsDto {
  @ApiProperty({ example: { total: 120, active: 115, deletedLast30Days: 2 } })
  accounts!: { total: number; active: number; deletedLast30Days: number };

  @ApiProperty({ example: { total: 210, active: 205 } })
  children!: { total: number; active: number };

  @ApiProperty({ description: "Upload counts grouped by UploadStatus." })
  uploadsByStatus!: Record<string, number>;

  @ApiProperty({ description: "FamilyItem counts grouped by itemType (event|deadline|requirement|parent_action|holiday)." })
  itemsByType!: Record<string, number>;

  @ApiProperty({
    example: {
      sentLast7Days: 340,
      failedLast7Days: 2,
      byChannel: [{ channel: "PUSH", sent: 300, failed: 1, scheduled: 5, skipped: 0 }],
    },
  })
  notifications!: { sentLast7Days: number; failedLast7Days: number; byChannel: NotificationChannelSnapshotDto[] };

  @ApiProperty({ type: ExtractionQualitySnapshotDto })
  extractionQuality!: ExtractionQualitySnapshotDto;

  @ApiProperty()
  generatedAt!: Date;
}

export class AggregateMetricsHistoryEntryDto {
  @ApiProperty()
  snapshotDate!: Date;

  @ApiProperty({ type: AggregateMetricsDto })
  metrics!: AggregateMetricsDto;
}

export class AggregateMetricsResponseDto {
  @ApiProperty({ type: AggregateMetricsDto })
  current!: AggregateMetricsDto;

  @ApiProperty({ type: AggregateMetricsHistoryEntryDto, isArray: true })
  history!: AggregateMetricsHistoryEntryDto[];
}

/// Phase 4, Module 7 — new Analytics slices. `grade` is `null` for children
/// with no grade recorded yet (Child.grade is optional) — still counted
/// rather than dropped, so the totals always reconcile with family_items'
/// true row count.
export class ItemsByGradeEntryDto {
  @ApiPropertyOptional({ nullable: true, example: "5" })
  grade!: string | null;

  @ApiProperty()
  itemCount!: number;
}

/// Computed via a raw `$queryRaw` grouped count (AnalyticsService.
/// computeItemsByGradeMetrics) rather than pulling every child+item row
/// into Node — see that method's doc comment for why, at "millions of
/// users" scale.
export class ItemsByGradeMetricsDto {
  @ApiProperty({ type: [ItemsByGradeEntryDto] })
  grades!: ItemsByGradeEntryDto[];

  @ApiProperty()
  generatedAt!: Date;
}

/// Aggregate-only (spec §44-45) — averages across every non-deleted
/// account, never a per-account list (that's Module 2 — Users & Children's
/// job). Medians are intentionally omitted: a true median needs either an
/// awkward raw-SQL percentile query or pulling every account's per-entity
/// count into Node, neither of which this pass is confident enough in to
/// ship — averages are the plan's primary ask.
export class UsagePerUserMetricsDto {
  @ApiProperty()
  avgUploadsPerAccount!: number;

  @ApiProperty()
  avgItemsPerAccount!: number;

  @ApiProperty({ description: "Denominator used for both averages — count of non-deleted accounts." })
  accountCount!: number;

  @ApiProperty()
  generatedAt!: Date;
}
