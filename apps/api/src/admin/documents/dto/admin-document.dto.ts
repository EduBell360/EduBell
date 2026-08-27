import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsDateString, IsEnum, IsOptional, IsUUID } from "class-validator";
import { ConfidenceOutcome, DocumentStatus } from "@edubell/shared-types";
import { PaginationQueryDto } from "../../dto/pagination.dto";

export class AdminDocumentSummaryDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ format: "uuid" })
  accountId!: string;

  @ApiProperty()
  originalFilename!: string;

  @ApiProperty()
  mimeType!: string;

  @ApiProperty({ enum: DocumentStatus })
  status!: DocumentStatus;

  @ApiPropertyOptional({ nullable: true })
  rejectionReason!: string | null;

  @ApiPropertyOptional({ nullable: true })
  pageCount!: number | null;

  @ApiProperty()
  createdAt!: Date;
}

/// Mirrors DocumentProcessingJob's readable fields (schema.prisma) — as of
/// this phase only one row per document exists (stage: "BUSINESS_RULES",
/// written once by BusinessRulesService); the per-stage-write pipeline
/// change is Module 5's job, not this phase's. `id` is included for
/// stable React list keys even though the plan's field list didn't spell
/// it out explicitly.
export class AdminProcessingJobDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty()
  stage!: string;

  @ApiProperty()
  attemptCount!: number;

  @ApiProperty()
  status!: string;

  @ApiPropertyOptional({ nullable: true })
  errorMessage!: string | null;

  @ApiPropertyOptional({ nullable: true })
  ocrConfidence!: number | null;

  @ApiPropertyOptional({ nullable: true })
  aiModel!: string | null;

  @ApiPropertyOptional({ nullable: true })
  aiPromptVersion!: string | null;

  @ApiPropertyOptional({ nullable: true })
  aiSchemaVersion!: string | null;

  @ApiPropertyOptional({ nullable: true })
  startedAt!: Date | null;

  @ApiPropertyOptional({ nullable: true })
  completedAt!: Date | null;
}

/// Minimal projection of an Event whose sourceDocumentId points at this
/// document — no title-adjacent PII, and deliberately not the full
/// AdminEventSummaryDto (this is a lightweight cross-reference, not a
/// duplicate of the Events module's own detail view).
export class AdminEventLinkDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiPropertyOptional({ enum: ConfidenceOutcome, nullable: true })
  confidenceOutcome!: ConfidenceOutcome | null;
}

export class AdminDocumentDetailDto extends AdminDocumentSummaryDto {
  @ApiProperty({ type: [AdminProcessingJobDto] })
  processingJobs!: AdminProcessingJobDto[];

  @ApiProperty({ type: [AdminEventLinkDto] })
  linkedEvents!: AdminEventLinkDto[];
}

export class AdminSignedUrlDto {
  @ApiProperty()
  url!: string;

  @ApiProperty()
  expiresInSeconds!: number;
}

export class AdminDocumentSearchQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: DocumentStatus })
  @IsOptional()
  @IsEnum(DocumentStatus)
  status?: DocumentStatus;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  accountId?: string;

  @ApiPropertyOptional({ example: "2026-01-01T00:00:00.000Z" })
  @IsOptional()
  @IsDateString()
  createdFrom?: string;

  @ApiPropertyOptional({ example: "2026-12-31T23:59:59.000Z" })
  @IsOptional()
  @IsDateString()
  createdTo?: string;
}
