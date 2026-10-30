import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  ConfidenceOutcome,
  CreatedByType,
  EventStatus,
  EventType,
  InputSourceType,
  OriginType,
  ProcessingMethodType,
} from "@edubell/shared-types";

/// spec §51 (no raw entities) + spec §69 (the provenance quartet is
/// informational, never something a parent sets — but it IS shown back so
/// the mobile UI can e.g. label a card "From uploaded document").
export class EventResponseDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  childId!: string | null;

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

  @ApiPropertyOptional({ nullable: true })
  description!: string | null;

  @ApiPropertyOptional({ nullable: true })
  location!: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  sourceDocumentId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  extractionConfidence!: number | null;

  @ApiPropertyOptional({ enum: ConfidenceOutcome, nullable: true })
  confidenceOutcome!: ConfidenceOutcome | null;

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

  @ApiProperty({ enum: EventStatus })
  status!: EventStatus;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;
}
