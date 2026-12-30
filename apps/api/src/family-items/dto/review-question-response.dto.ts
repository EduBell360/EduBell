import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { ReviewQuestionStatus, ReviewQuestionType } from "@edubell/shared-types";

export class ReviewQuestionResponseDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ format: "uuid" })
  familyItemId!: string;

  @ApiProperty({ enum: ReviewQuestionType })
  questionType!: ReviewQuestionType;

  @ApiProperty({ enum: ReviewQuestionStatus })
  status!: ReviewQuestionStatus;

  @ApiPropertyOptional({ nullable: true })
  nudgedAt!: Date | null;

  @ApiProperty()
  createdAt!: Date;
}
