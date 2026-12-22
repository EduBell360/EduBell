import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsDateString, IsEnum, IsOptional, IsUUID } from "class-validator";
import { UploadStatus, FamilyItemReviewStatus } from "@edubell/shared-types";
import { PaginationQueryDto } from "../../dto/pagination.dto";

export class AdminUploadSummaryDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ format: "uuid" })
  accountId!: string;

  @ApiPropertyOptional({ nullable: true })
  originalFilename!: string | null;

  @ApiPropertyOptional({ nullable: true })
  mimeType!: string | null;

  @ApiProperty({ enum: UploadStatus })
  status!: UploadStatus;

  @ApiPropertyOptional({ nullable: true })
  rejectionReason!: string | null;

  @ApiPropertyOptional({ nullable: true })
  pageCount!: number | null;

  @ApiProperty()
  createdAt!: Date;
}

/// Mirrors ExtractionRun's readable fields (schema.prisma, brief §12/§14 —
/// "record per call: model, prompt version, input/output/cached tokens,
/// latency, result JSON"). Replaces the old per-stage DocumentProcessingJob
/// funnel (SCAN/OCR/AI_EXTRACT/BUSINESS_RULES) — that whole concept doesn't
/// exist in the Document Engine pipeline, which is one Claude call (plus,
/// rarely, one Sonnet escalation call) per document, not a multi-stage job
/// queue. A failed call never reaches this table at all (the upload is
/// marked FAILED directly instead), so there's no errorMessage/status field
/// here the way the old DTO had one.
export class AdminExtractionRunDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty()
  model!: string;

  @ApiProperty()
  promptVersion!: string;

  @ApiProperty()
  escalated!: boolean;

  @ApiProperty()
  inputTokens!: number;

  @ApiProperty()
  outputTokens!: number;

  @ApiProperty()
  cachedTokens!: number;

  @ApiProperty()
  latencyMs!: number;

  @ApiProperty()
  createdAt!: Date;
}

/// Minimal projection of a FamilyItem whose uploadId points at this upload
/// — no title-adjacent PII beyond the title itself, and deliberately not the
/// full review-screen detail (this is a lightweight cross-reference).
export class AdminFamilyItemLinkDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ enum: FamilyItemReviewStatus })
  reviewStatus!: FamilyItemReviewStatus;
}

export class AdminUploadDetailDto extends AdminUploadSummaryDto {
  @ApiProperty({ type: [AdminExtractionRunDto] })
  extractionRuns!: AdminExtractionRunDto[];

  @ApiProperty({ type: [AdminFamilyItemLinkDto] })
  linkedFamilyItems!: AdminFamilyItemLinkDto[];
}

export class AdminSignedUrlDto {
  @ApiProperty()
  url!: string;

  @ApiProperty()
  expiresInSeconds!: number;
}

export class AdminUploadSearchQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: UploadStatus })
  @IsOptional()
  @IsEnum(UploadStatus)
  status?: UploadStatus;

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
