import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsDateString, IsOptional, IsString, IsUUID, MaxLength } from "class-validator";
import { IsAcademicEventType } from "@edubell/validation";
import { EventType } from "@edubell/shared-types";

/// Backs the "Add Academic Event" flow (spec §4) — deliberately NOT a generic
/// calendar-event DTO. eventType is deterministically restricted to the
/// academic-category allowlist by @IsAcademicEventType (Business Rule 9);
/// no AI call happens for this simple case.
export class CreateEventDto {
  @ApiProperty()
  @IsUUID()
  childId!: string;

  @ApiProperty({ example: "Mathematics Examination" })
  @IsString()
  @MaxLength(200)
  title!: string;

  @ApiProperty({ enum: EventType })
  @IsAcademicEventType()
  eventType!: EventType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  startDateTime?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  endDateTime?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  deadline?: string;

  @ApiPropertyOptional({ example: "Chapters: Fractions, Decimals and Geometry" })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  location?: string;
}
