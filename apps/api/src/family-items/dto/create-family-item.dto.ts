import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsArray, IsIn, IsISO8601, IsOptional, IsString, IsUUID, Length } from "class-validator";
import { CATEGORIES, ITEM_TYPES } from "../../providers/ai/document-extraction-schema";

/// Manual entry (EduBell-Mobile's "enter the event details yourself" form)
/// has no Upload behind it — every field a parent could type is accepted
/// directly here rather than going through the extraction pipeline.
/// createdBy/inputSource/origin/processingMethod are set by the service,
/// never by the client (Business Rule 14 / the provenance quartet
/// convention), same as every other FamilyItem creation path.
export class CreateFamilyItemDto {
  @ApiPropertyOptional({ format: "uuid", nullable: true })
  @IsOptional()
  @IsUUID()
  childId?: string | null;

  @ApiProperty({ enum: ITEM_TYPES })
  @IsIn(ITEM_TYPES)
  itemType!: string;

  @ApiPropertyOptional({ enum: CATEGORIES, nullable: true })
  @IsOptional()
  @IsIn([...CATEGORIES, null])
  category?: string | null;

  @ApiProperty()
  @IsString()
  @Length(1, 300)
  title!: string;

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

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  details?: string | null;
}
