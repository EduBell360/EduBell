import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsOptional, IsString, MaxLength } from "class-validator";
import { IsE164PhoneNumber } from "@edubell/validation";

/// Finishes a brand-new "Continue with Google" signup. `ticket` (from
/// GoogleAuthResponseDto) is the only source of truth for the email being
/// registered — AuthService.completeGoogleSignup re-derives it from the
/// ticket's signature rather than trusting a client-supplied email, so a
/// caller can't register an account against someone else's address.
export class CompleteGoogleSignupDto {
  @ApiProperty()
  @IsString()
  ticket!: string;

  @ApiProperty({ example: "+919876543210" })
  @IsE164PhoneNumber()
  phoneNumber!: string;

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
