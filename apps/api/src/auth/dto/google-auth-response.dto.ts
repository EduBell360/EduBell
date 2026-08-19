import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

/// SIGNED_IN: the Google-verified email already matches an existing
/// account — session tokens are ready. NEEDS_PHONE_NUMBER: first time this
/// Google account has signed in — `ticket` is a short-lived, server-signed
/// token carrying the verified email; the login screen shows a "add your
/// phone number" step and resubmits it via POST /auth/social/google/complete.
export class GoogleAuthResponseDto {
  @ApiProperty({ enum: ["SIGNED_IN", "NEEDS_PHONE_NUMBER"] })
  status!: "SIGNED_IN" | "NEEDS_PHONE_NUMBER";

  @ApiPropertyOptional()
  accessToken?: string;

  @ApiPropertyOptional()
  refreshToken?: string;

  @ApiPropertyOptional({ example: "Bearer" })
  tokenType?: string;

  @ApiPropertyOptional()
  expiresIn?: number;

  @ApiPropertyOptional({ description: "Short-lived ticket for POST /auth/social/google/complete" })
  ticket?: string;

  @ApiPropertyOptional({ description: "The verified Google email, for display only" })
  email?: string;
}
