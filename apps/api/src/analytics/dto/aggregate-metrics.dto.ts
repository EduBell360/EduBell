import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

/// A compact fold of the AI Quality module's own read side (Phase 3,
/// Module 5) into the shared aggregate blob — "fold into the read-model,
/// don't fork it" — so AnalyticsDailySnapshot's daily cron picks up AI-
/// quality trend history for free. Deliberately just the funnel counts +
/// overall parent-correction rate, not the full example list (that stays
/// live-only, served by AdminAiQualityService.getParentCorrectionRate).
export class AiQualitySnapshotDto {
  @ApiProperty({
    description: "Per-stage completed/failed/skipped counts, keyed by DocumentProcessingJob.stage.",
    example: { OCR: { completed: 100, failed: 2, skipped: 0 } },
  })
  funnel!: Record<string, { completed: number; failed: number; skipped: number }>;

  /// count(Event where createdBy=SYSTEM AND updatedBy=PARENT) / count(Event
  /// where createdBy=SYSTEM), or 0 when the denominator is 0.
  @ApiProperty()
  parentCorrectionRate!: number;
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

  @ApiProperty({ description: "Document counts grouped by DocumentStatus." })
  documentsByStatus!: Record<string, number>;

  @ApiProperty({ description: "Event counts grouped by EventType." })
  eventsByType!: Record<string, number>;

  @ApiProperty({ description: "Event counts grouped by ConfidenceOutcome." })
  eventsByConfidenceOutcome!: Record<string, number>;

  @ApiProperty({
    example: {
      sentLast7Days: 340,
      failedLast7Days: 2,
      byChannel: [{ channel: "PUSH", sent: 300, failed: 1, scheduled: 5, skipped: 0 }],
    },
  })
  notifications!: { sentLast7Days: number; failedLast7Days: number; byChannel: NotificationChannelSnapshotDto[] };

  @ApiProperty({ type: AiQualitySnapshotDto })
  aiQuality!: AiQualitySnapshotDto;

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
/// rather than dropped, so the totals always reconcile with the events
/// table's true row count.
export class EventsByGradeEntryDto {
  @ApiPropertyOptional({ nullable: true, example: "5" })
  grade!: string | null;

  @ApiProperty()
  eventCount!: number;
}

/// Computed via a raw `$queryRaw` grouped count (AnalyticsService.
/// computeEventsByGradeMetrics) rather than pulling every child+event row
/// into Node — see that method's doc comment for why, at "millions of
/// users" scale.
export class EventsByGradeMetricsDto {
  @ApiProperty({ type: [EventsByGradeEntryDto] })
  grades!: EventsByGradeEntryDto[];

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
  avgDocumentsPerAccount!: number;

  @ApiProperty()
  avgEventsPerAccount!: number;

  @ApiProperty({ description: "Denominator used for both averages — count of non-deleted accounts." })
  accountCount!: number;

  @ApiProperty()
  generatedAt!: Date;
}
