import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsArray, IsIn, IsISO8601, IsOptional, IsString, IsUUID } from "class-validator";
import { CATEGORIES } from "../../providers/ai/document-extraction-schema";

/// Brief §5 stage 7 "edit" action — a parent can correct a wrong/garbled
/// extracted field before confirming, same spirit as the legacy
/// UpdateEventDto. Every edit is diffed and logged (ReviewFeedback), not
/// just applied silently.
export class UpdateFamilyItemDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  titleEn?: string | null;

  @ApiPropertyOptional({ enum: CATEGORIES, nullable: true })
  @IsOptional()
  @IsIn([...CATEGORIES, null])
  category?: string | null;

  @ApiPropertyOptional({ nullable: true, description: "ISO 8601 date" })
  @IsOptional()
  @IsISO8601()
  dateStart?: string | null;

  @ApiPropertyOptional({ nullable: true, description: "ISO 8601 date" })
  @IsOptional()
  @IsISO8601()
  dateEnd?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  time?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  location?: string | null;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  requirements?: string[];

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  parentAction?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  details?: string | null;

  // Reassigning to a different child — same ChangeType.CHILD_REASSIGN
  // spirit as the legacy UpdateEventDto, recorded via ReviewFeedback here.
  @ApiPropertyOptional({ format: "uuid", nullable: true })
  @IsOptional()
  @IsUUID()
  childId?: string | null;
}
