import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

/// OTP_SENT: the code went out (returning account resolved via whichever
/// identifier was given, or a first-time signup that already supplied
/// both). NEEDS_SECOND_IDENTIFIER: no account matched the single
/// identifier given, and this account has never been seen before — the
/// login screen should ask for `missing` and resubmit with both fields.
export class RequestOtpResponseDto {
  @ApiProperty({ enum: ["OTP_SENT", "NEEDS_SECOND_IDENTIFIER"] })
  status!: "OTP_SENT" | "NEEDS_SECOND_IDENTIFIER";

  @ApiPropertyOptional({ enum: ["phoneNumber", "email"] })
  missing?: "phoneNumber" | "email";
}
