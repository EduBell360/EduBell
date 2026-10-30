import { ApiProperty } from "@nestjs/swagger";
import { IsString, MaxLength, MinLength } from "class-validator";

/// Paste-text extraction entry point — a plain JSON body, unlike upload()'s
/// raw multipart (validated by DocumentValidationService instead). 20,000
/// chars is comfortably under Nest's default 100kb JSON body limit even
/// accounting for multi-byte UTF-8, and generous for anything realistically
/// copied from a WhatsApp message.
export class CreateTextDocumentDto {
  @ApiProperty({ minLength: 10, maxLength: 20000, example: "Sports Day is on 12th March for Grades 1-5, report by 8am." })
  @IsString()
  @MinLength(10)
  @MaxLength(20000)
  text!: string;
}
