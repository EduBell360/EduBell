import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsEmail, IsEnum, IsOptional, IsString, MaxLength } from "class-validator";

export enum SupportRequestCategory {
  PROBLEM = "PROBLEM",
  FEEDBACK = "FEEDBACK",
}

export class CreateSupportRequestDto {
  /// "Existing or alternate email" — the contact email the parent wants a
  /// reply sent to; deliberately a client-supplied field rather than always
  /// using the signed-in account's own registered email (AccountContext.email),
  /// since a parent may want support to reply somewhere else entirely.
  @ApiProperty({ example: "parent@example.com" })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: "The app crashes when I try to add a new child.", maxLength: 600 })
  @IsString()
  @MaxLength(600)
  description!: string;

  /// Defaults to PROBLEM — lets the mobile Contact Us form's "Report a
  /// problem"/"Share feedback" chip selector tag the email subject for
  /// support-inbox triage, without needing two separate endpoints.
  @ApiPropertyOptional({ enum: SupportRequestCategory, default: SupportRequestCategory.PROBLEM })
  @IsOptional()
  @IsEnum(SupportRequestCategory)
  category?: SupportRequestCategory;
}
