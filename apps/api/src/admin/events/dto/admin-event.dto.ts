import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsDateString, IsEnum, IsOptional, IsUUID } from "class-validator";
import {
  ConfidenceOutcome,
  CreatedByType,
  EventStatus,
  EventType,
  InputSourceType,
  OriginType,
  ProcessingMethodType,
} from "@edubell/shared-types";
import { PaginationQueryDto } from "../../dto/pagination.dto";
import { EventHistoryEntryDto } from "../../../event-history/dto/event-history-entry.dto";

/// PII-isolation design (spec, Module 3): no child name/PII anywhere in the
/// Events module — just `childId`, with the admin UI expected to deep-link
/// into Users & Children if a name is ever needed (that screen owns the
/// explicit, audited PII-reveal flow).
export class AdminEventSummaryDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ enum: EventType })
  eventType!: EventType;

  @ApiPropertyOptional({ nullable: true })
  startDateTime!: Date | null;

  @ApiPropertyOptional({ nullable: true })
  endDateTime!: Date | null;

  @ApiPropertyOptional({ nullable: true })
  deadline!: Date | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  childId!: string | null;

  @ApiProperty({ enum: EventStatus })
  status!: EventStatus;

  @ApiPropertyOptional({ enum: ConfidenceOutcome, nullable: true })
  confidenceOutcome!: ConfidenceOutcome | null;

  @ApiProperty()
  createdAt!: Date;
}

/// Adds the provenance quartet, confidence signals, the derived
/// `isParentCorrected` flag (computed in AdminEventsService, never stored),
/// and the full change history nested in one response — per the plan,
/// "always wanted together for the full detail screen" rather than a
/// separate history endpoint.
export class AdminEventDetailDto extends AdminEventSummaryDto {
  @ApiProperty({ enum: CreatedByType })
  createdBy!: CreatedByType;

  @ApiProperty({ enum: InputSourceType })
  inputSource!: InputSourceType;

  @ApiProperty({ enum: OriginType })
  origin!: OriginType;

  @ApiProperty({ enum: ProcessingMethodType })
  processingMethod!: ProcessingMethodType;

  @ApiProperty({ enum: CreatedByType })
  updatedBy!: CreatedByType;

  @ApiPropertyOptional({ nullable: true })
  extractionConfidence!: number | null;

  @ApiPropertyOptional({ type: [String], nullable: true })
  confidenceReasons!: string[] | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  sourceDocumentId!: string | null;

  @ApiPropertyOptional({ nullable: true, type: Object })
  sourceDocument!: { id: string; status: string } | null;

  /// The only available signal for "AI-created, parent has edited it" — no
  /// dedicated correction table exists (spec, Module 3).
  @ApiProperty()
  isParentCorrected!: boolean;

  @ApiProperty({ type: [EventHistoryEntryDto] })
  changeHistory!: EventHistoryEntryDto[];
}

export class AdminEventSearchQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: "2026-01-01T00:00:00.000Z" })
  @IsOptional()
  @IsDateString()
  startFrom?: string;

  @ApiPropertyOptional({ example: "2026-12-31T23:59:59.000Z" })
  @IsOptional()
  @IsDateString()
  startTo?: string;

  @ApiPropertyOptional({ enum: EventType })
  @IsOptional()
  @IsEnum(EventType)
  eventType?: EventType;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  childId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  accountId?: string;

  @ApiPropertyOptional({ enum: InputSourceType })
  @IsOptional()
  @IsEnum(InputSourceType)
  inputSource?: InputSourceType;

  @ApiPropertyOptional({ enum: OriginType })
  @IsOptional()
  @IsEnum(OriginType)
  origin?: OriginType;

  @ApiPropertyOptional({ enum: ConfidenceOutcome })
  @IsOptional()
  @IsEnum(ConfidenceOutcome)
  confidenceOutcome?: ConfidenceOutcome;

  @ApiPropertyOptional({ enum: EventStatus })
  @IsOptional()
  @IsEnum(EventStatus)
  status?: EventStatus;
}
