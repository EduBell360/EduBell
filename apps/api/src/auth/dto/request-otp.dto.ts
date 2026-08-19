import { ApiProperty } from "@nestjs/swagger";
import { IsEmail } from "class-validator";
import { IsE164PhoneNumber } from "@edubell/validation";

/// Dual-OTP login: requesting a login/signup now sends two independent
/// codes — one to the phone (SMS), one to the email address given here.
export class RequestOtpDto {
  @ApiProperty({ example: "+919876543210" })
  @IsE164PhoneNumber()
  phoneNumber!: string;

  @ApiProperty({ example: "priya@example.com" })
  @IsEmail()
  email!: string;
}
