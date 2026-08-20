import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsEmail, IsOptional } from "class-validator";
import { IsE164PhoneNumber } from "@edubell/validation";

/// Smart single-identifier login: a parent only has to type ONE thing —
/// their phone number OR their email. AuthService resolves the other side
/// automatically for a returning account (found by whichever identifier was
/// given); a brand-new account still needs both eventually, since Account
/// requires a phone (Auth0 identity key) and an email (second delivery
/// channel) — see RequestOtpResponseDto's NEEDS_SECOND_IDENTIFIER status,
/// which the login screen reacts to by asking for just the missing one.
export class RequestOtpDto {
  @ApiPropertyOptional({ example: "+919876543210" })
  @IsOptional()
  @IsE164PhoneNumber()
  phoneNumber?: string;

  @ApiPropertyOptional({ example: "priya@example.com" })
  @IsOptional()
  @IsEmail()
  email?: string;
}
