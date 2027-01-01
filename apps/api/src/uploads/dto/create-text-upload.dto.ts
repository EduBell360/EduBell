import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from "class-validator";

/// Paste-text entry point for the Document Engine pipeline — mirrors
/// CreateTextDocumentDto (legacy documents module) exactly.
export class CreateTextUploadDto {
  @ApiProperty({ minLength: 10, maxLength: 20000, example: "Sports Day is on 12th March for Grades 1-5, report by 8am." })
  @IsString()
  @MinLength(10)
  @MaxLength(20000)
  text!: string;

  @ApiPropertyOptional({ format: "uuid", description: "D24: the child the parent picked for this message" })
  @IsOptional()
  @IsUUID()
  childIdHint?: string;
}
