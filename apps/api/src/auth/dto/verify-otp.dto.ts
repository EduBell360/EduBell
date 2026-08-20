import { ApiPropertyOptional, ApiProperty } from "@nestjs/swagger";
import { IsEmail, IsOptional, IsString, Length, MaxLength } from "class-validator";
import { IsE164PhoneNumber } from "@edubell/validation";

/// Mirrors RequestOtpDto's smart-identifier shape (see its doc comment) —
/// whichever of phoneNumber/email the parent typed at request time, they
/// send back here too; AuthService re-resolves the other side the same way
/// before checking the code. firstName/lastName only matter the one time
/// this verification actually creates a brand-new account (signup.tsx's
/// name step) — ignored for a returning account, which already has a name.
export class VerifyOtpDto {
  @ApiPropertyOptional({ example: "+919876543210" })
  @IsOptional()
  @IsE164PhoneNumber()
  phoneNumber?: string;

  @ApiPropertyOptional({ example: "priya@example.com" })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiProperty({ example: "123456", description: "The code sent via SMS and email (either copy works)" })
  @IsString()
  @Length(4, 8)
  code!: string;

  @ApiPropertyOptional({ example: "Priya" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  firstName?: string;

  @ApiPropertyOptional({ example: "Sharma" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  lastName?: string;
}
