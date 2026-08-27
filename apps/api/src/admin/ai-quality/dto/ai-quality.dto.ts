import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsDateString, IsOptional } from "class-validator";

/// Shared query shape for every AI Quality endpoint (Phase 3, Module 5) —
/// an optional `[from, to]` window. Deliberately plain `IsDateString`
/// strings (not `Date`) at the DTO boundary, matching every other admin
/// search DTO in this codebase (e.g. AdminDocumentSearchQueryDto,
/// AdminEventSearchQueryDto) — query-string values always arrive as
/// strings; the service converts to `Date` at the point it builds a Prisma
/// `where` clause.
export class AiQualityQueryDto {
  @ApiPropertyOptional({ example: "2026-01-01T00:00:00.000Z" })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({ example: "2026-12-31T23:59:59.000Z" })
  @IsOptional()
  @IsDateString()
  to?: string;
}

/// Ordered stage list the funnel/failure-rate endpoints always report in,
/// even for a stage with zero rows in the window (zero-filled, matching
/// AnalyticsService.countByEnum's own zero-fill convention).
export const AI_QUALITY_STAGE_ORDER = ["SCAN", "OCR", "AI_EXTRACT", "CHILD_MATCH", "BUSINESS_RULES"] as const;

export class AiQualityStageFunnelEntryDto {
  @ApiProperty({ example: "OCR" })
  stage!: string;

  @ApiProperty()
  completed!: number;

  @ApiProperty()
  failed!: number;

  @ApiProperty()
  skipped!: number;

  @ApiProperty()
  total!: number;
}

/// One row per pipeline stage, in AI_QUALITY_STAGE_ORDER — the read-side
/// view of the per-stage DocumentProcessingJob rows the Part A pipeline
/// change (this same phase) started writing.
export class AiQualityFunnelDto {
  @ApiProperty({ type: [AiQualityStageFunnelEntryDto] })
  stages!: AiQualityStageFunnelEntryDto[];

  @ApiProperty()
  generatedAt!: Date;
}

/// One confidence-score bucket. Boundaries are `[min, max)` for every
/// bucket except the last, which is `[min, max]` (closed) so a perfect
/// 1.0 confidence score — a real, reachable value — lands somewhere
/// instead of falling through every bucket. A value sitting exactly on an
/// interior boundary (e.g. 0.5, 0.7, 0.9) always belongs to the bucket
/// where that value is the *lower* bound, never the one where it's the
/// upper bound.
export class ConfidenceBucketDto {
  @ApiProperty({ example: "0.7–0.9" })
  label!: string;

  @ApiProperty()
  min!: number;

  @ApiProperty()
  max!: number;

  @ApiProperty()
  count!: number;
}

export class AiQualityConfidenceDistributionDto {
  @ApiProperty({ type: [ConfidenceBucketDto] })
  buckets!: ConfidenceBucketDto[];

  /// Count of events actually bucketed (i.e. with a non-null
  /// extractionConfidence) — the denominator the buckets' counts sum to,
  /// not the total row count of every Event in the window.
  @ApiProperty()
  totalEvents!: number;
}

/// One parent-edited field on one AI-created event — shaped for direct
/// display, never the raw EventChangeHistory row. `confidenceOutcome`
/// changes are excluded (spec): that field can move on its own via
/// /events/:id/confirm without representing a parent "correcting" the AI's
/// extracted content.
export class ParentCorrectionExampleDto {
  @ApiProperty({ format: "uuid" })
  eventId!: string;

  @ApiProperty()
  eventTitle!: string;

  @ApiProperty()
  fieldName!: string;

  @ApiPropertyOptional({ nullable: true })
  oldValue!: string | null;

  @ApiPropertyOptional({ nullable: true })
  newValue!: string | null;

  @ApiProperty()
  changedAt!: Date;
}

export class AiQualityCorrectionRateDto {
  /// count(Event where createdBy=SYSTEM AND updatedBy=PARENT)
  @ApiProperty()
  numerator!: number;

  /// count(Event where createdBy=SYSTEM)
  @ApiProperty()
  denominator!: number;

  /// numerator/denominator, or 0 when denominator is 0 (never NaN/Infinity).
  @ApiProperty()
  rate!: number;

  @ApiProperty({ type: [ParentCorrectionExampleDto] })
  examples!: ParentCorrectionExampleDto[];
}

export class AiQualityStageFailureRateDto {
  @ApiProperty({ example: "AI_EXTRACT" })
  stage!: string;

  @ApiProperty()
  failed!: number;

  @ApiProperty()
  total!: number;

  /// failed/total, or 0 when total is 0 (never NaN/Infinity).
  @ApiProperty()
  failureRate!: number;
}

export class AiQualityFailureRateDto {
  @ApiProperty({ type: [AiQualityStageFailureRateDto] })
  stages!: AiQualityStageFailureRateDto[];
}
