import { Injectable } from "@nestjs/common";
import { OtpChannel } from "@edubell/shared-types";
import { PrismaService } from "../database/prisma.service";
import { OtpChallengeService } from "./otp/otp-challenge.service";
import { AuthTokenService } from "./token/auth-token.service";
import type { RequestOtpDto } from "./dto/request-otp.dto";
import type { VerifyOtpDto } from "./dto/verify-otp.dto";
import type { RefreshTokenDto } from "./dto/refresh-token.dto";
import type { TokenResponseDto } from "./dto/token-response.dto";

/// Orchestrates the dual-OTP registration/login flow (auth architecture
/// change): OTP challenge/response is entirely our own (OtpChallengeService),
/// run independently for phone (SMS) and email — both must verify before a
/// session is issued. Auth0 (via AuthTokenService) is brought in only once
/// both codes have already verified, to mint the session token the rest of
/// the API trusts (Decision D1); the phone number remains Auth0's identity
/// key (unchanged), email is a required account attribute and a second
/// verification factor, not a second Auth0 identity. Account/account_member
/// auto-provisioning happens here, on first successful verification — never
/// during OTP request, so an unverified phone/email pair never creates an
/// account.
@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly otpChallengeService: OtpChallengeService,
    private readonly authTokenService: AuthTokenService,
  ) {}

  async requestOtp(dto: RequestOtpDto): Promise<{ status: string }> {
    await this.otpChallengeService.requestChallenge(dto.phoneNumber, OtpChannel.PHONE);
    await this.otpChallengeService.requestChallenge(dto.email, OtpChannel.EMAIL);
    return { status: "OTP_SENT" };
  }

  async verifyOtp(dto: VerifyOtpDto): Promise<TokenResponseDto> {
    // Both factors are required (auth architecture change) — verified
    // independently; either one failing throws before anything about the
    // account is read or written (OtpChallengeService already makes each
    // code single-use regardless of the other's outcome).
    await this.otpChallengeService.verifyChallenge(dto.phoneNumber, OtpChannel.PHONE, dto.phoneCode);
    await this.otpChallengeService.verifyChallenge(dto.email, OtpChannel.EMAIL, dto.emailCode);

    const existingAccount = await this.prisma.account.findUnique({ where: { phoneNumber: dto.phoneNumber } });

    const { externalUserId, accessToken, refreshToken, expiresIn } = await this.authTokenService.authenticate(
      dto.phoneNumber,
      existingAccount?.auth0UserId,
    );

    if (!existingAccount) {
      const account = await this.prisma.account.create({
        data: { phoneNumber: dto.phoneNumber, email: dto.email, auth0UserId: externalUserId },
      });
      // MVP: exactly one member per account (spec §12) — modeled as its own
      // table now so multi-guardian support (Phase 2) needs no schema change.
      await this.prisma.accountMember.create({
        data: { accountId: account.id, role: "PRIMARY_GUARDIAN" },
      });
    } else {
      // Keeps a pre-existing account's email current if it was ever
      // changed, and syncs auth0UserId the one time a pre-existing
      // local-mode account authenticates for real.
      const data: { auth0UserId?: string; email?: string } = {};
      if (existingAccount.auth0UserId !== externalUserId) data.auth0UserId = externalUserId;
      if (existingAccount.email !== dto.email) data.email = dto.email;
      if (Object.keys(data).length > 0) {
        await this.prisma.account.update({ where: { id: existingAccount.id }, data });
      }
    }

    return { accessToken, refreshToken, tokenType: "Bearer", expiresIn };
  }

  async refreshToken(dto: RefreshTokenDto): Promise<TokenResponseDto> {
    const { accessToken, refreshToken, expiresIn } = await this.authTokenService.refreshTokens(dto.refreshToken);
    return { accessToken, refreshToken, tokenType: "Bearer", expiresIn };
  }
}
