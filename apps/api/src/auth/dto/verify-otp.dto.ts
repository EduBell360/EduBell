import { ApiProperty } from "@nestjs/swagger";
import { IsEmail, IsString, Length } from "class-validator";
import { IsE164PhoneNumber } from "@edubell/validation";

/// Dual-OTP login: both codes must verify (AuthService) before a session is
/// issued — see OtpChallengeService's doc comment on why a correctly-entered
/// code is still consumed even if the other channel's code turns out wrong.
export class VerifyOtpDto {
  @ApiProperty({ example: "+919876543210" })
  @IsE164PhoneNumber()
  phoneNumber!: string;

  @ApiProperty({ example: "priya@example.com" })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: "123456", description: "Code sent via SMS to phoneNumber" })
  @IsString()
  @Length(4, 8)
  phoneCode!: string;

  @ApiProperty({ example: "654321", description: "Code sent via email to email" })
  @IsString()
  @Length(4, 8)
  emailCode!: string;
}
