import { Injectable } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";
import { OtpChallengeService } from "./otp/otp-challenge.service";
import { AuthTokenService } from "./token/auth-token.service";
import type { RequestOtpDto } from "./dto/request-otp.dto";
import type { VerifyOtpDto } from "./dto/verify-otp.dto";
import type { RefreshTokenDto } from "./dto/refresh-token.dto";
import type { TokenResponseDto } from "./dto/token-response.dto";

/// Orchestrates the phone+OTP registration/login flow (spec §11): OTP
/// challenge/response is entirely our own (OtpChallengeService); Auth0 (via
/// AuthTokenService) is brought in only once OTP verification has already
/// succeeded, to mint the session token the rest of the API trusts
/// (Decision D1). Account/account_member auto-provisioning happens here, on
/// first successful verification — never during OTP request, so an
/// unverified phone number never creates an account.
@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly otpChallengeService: OtpChallengeService,
    private readonly authTokenService: AuthTokenService,
  ) {}

  async requestOtp(dto: RequestOtpDto): Promise<{ status: string }> {
    await this.otpChallengeService.requestChallenge(dto.phoneNumber);
    return { status: "OTP_SENT" };
  }

  async verifyOtp(dto: VerifyOtpDto): Promise<TokenResponseDto> {
    await this.otpChallengeService.verifyChallenge(dto.phoneNumber, dto.code);

    const existingAccount = await this.prisma.account.findUnique({ where: { phoneNumber: dto.phoneNumber } });

    const { externalUserId, accessToken, refreshToken, expiresIn } = await this.authTokenService.authenticate(
      dto.phoneNumber,
      existingAccount?.auth0UserId,
    );

    if (!existingAccount) {
      const account = await this.prisma.account.create({
        data: { phoneNumber: dto.phoneNumber, auth0UserId: externalUserId },
      });
      // MVP: exactly one member per account (spec §12) — modeled as its own
      // table now so multi-guardian support (Phase 2) needs no schema change.
      await this.prisma.accountMember.create({
        data: { accountId: account.id, role: "PRIMARY_GUARDIAN" },
      });
    } else if (existingAccount.auth0UserId !== externalUserId) {
      // Only ever differs in auth0 mode, the very first time a pre-existing
      // local-mode account authenticates for real — keeps the two in sync.
      await this.prisma.account.update({ where: { id: existingAccount.id }, data: { auth0UserId: externalUserId } });
    }

    return { accessToken, refreshToken, tokenType: "Bearer", expiresIn };
  }

  async refreshToken(dto: RefreshTokenDto): Promise<TokenResponseDto> {
    const { accessToken, refreshToken, expiresIn } = await this.authTokenService.refreshTokens(dto.refreshToken);
    return { accessToken, refreshToken, tokenType: "Bearer", expiresIn };
  }
}
