import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsArray, IsISO8601, IsOptional, IsString, IsUUID, Matches } from "class-validator";

/// One DTO covering all three brief §16/D26 review-question types (CHILD,
/// DATE, SECTION_LABEL) — only the field matching the question's own
/// questionType is required; which one is validated in the service, since
/// it depends on the question being answered, not on the request shape
/// alone.
export class AnswerReviewQuestionDto {
  @ApiPropertyOptional({ format: "uuid", description: "Required to answer a CHILD question." })
  @IsOptional()
  @IsUUID()
  childId?: string;

  @ApiPropertyOptional({ description: "ISO 8601 date — required to answer a DATE question." })
  @IsOptional()
  @IsISO8601()
  date?: string;

  @ApiPropertyOptional({ example: "09:30", description: "Time for a DATE question, if the parent gave one." })
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: "time must be HH:mm" })
  time?: string;

  @ApiPropertyOptional({ type: [String], description: "Required to answer a SECTION_LABEL question." })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  resolvedGrades?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  resolvedSections?: string[];
}
