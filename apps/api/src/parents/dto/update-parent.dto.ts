import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsEmail, IsOptional, IsString, MaxLength } from "class-validator";

export class UpdateParentDto {
  @ApiPropertyOptional({ example: "Priya Sharma" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  displayName?: string;

  /// Always optional/secondary — phone+OTP remains the sole login
  /// mechanism. Adding an email here only ever gives notifications
  /// (Part 27's weekly-summary email mirror) somewhere to send to.
  @ApiPropertyOptional({ example: "priya@example.com" })
  @IsOptional()
  @IsEmail()
  email?: string;
}
