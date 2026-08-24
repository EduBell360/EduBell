import { ApiProperty } from "@nestjs/swagger";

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

  @ApiProperty({ example: { sentLast7Days: 340, failedLast7Days: 2 } })
  notifications!: { sentLast7Days: number; failedLast7Days: number };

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
