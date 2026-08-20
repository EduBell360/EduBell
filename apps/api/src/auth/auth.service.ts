import { BadRequestException, Injectable, UnauthorizedException } from "@nestjs/common";
import * as jwt from "jsonwebtoken";
import { PrismaService } from "../database/prisma.service";
import { AppConfigService } from "../config/app-config.service";
import { OtpChallengeService } from "./otp/otp-challenge.service";
import { AuthTokenService } from "./token/auth-token.service";
import { Auth0ManagementClient } from "./token/auth0-management.client";
import type { RequestOtpDto } from "./dto/request-otp.dto";
import type { RequestOtpResponseDto } from "./dto/request-otp-response.dto";
import type { VerifyOtpDto } from "./dto/verify-otp.dto";
import type { RefreshTokenDto } from "./dto/refresh-token.dto";
import type { TokenResponseDto } from "./dto/token-response.dto";
import type { GoogleAuthDto } from "./dto/google-auth.dto";
import type { GoogleAuthResponseDto } from "./dto/google-auth-response.dto";
import type { CompleteGoogleSignupDto } from "./dto/complete-google-signup.dto";

interface PendingGoogleSignupTicket {
  email: string;
  googleSub: string;
  purpose: "google_signup";
}

interface ResolvedIdentifiers {
  phoneNumber: string;
  email: string;
}

/// Account.displayName stays a single free-text field (matches the
/// existing parents/settings API — see UpdateParentDto) rather than
/// separate firstName/lastName columns; signup collects them as two
/// fields for better UX, but they're combined here at account-creation
/// time. lastName is optional (mirrors Child.firstName/lastName).
function combineDisplayName(firstName?: string, lastName?: string): string | null {
  const combined = [firstName, lastName].filter((part) => part && part.trim().length > 0).join(" ");
  return combined.length > 0 ? combined : null;
}

/// Orchestrates the smart, shared-OTP registration/login flow: a parent
/// only has to type ONE identifier (phone or email) — resolveIdentifiers
/// fills in the other side from an existing account, if one matches. OTP
/// challenge/response is entirely our own (OtpChallengeService), which
/// sends one code via both phone (SMS) and email and accepts either
/// channel's copy back. Auth0 (via AuthTokenService) is brought in only
/// once that code has verified, to mint the session token the rest of the
/// API trusts (Decision D1); the phone number remains Auth0's identity key
/// (unchanged). Account/account_member auto-provisioning happens here, on
/// first successful verification — never during OTP request, so an
/// unverified phone/email pair never creates an account.
@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly otpChallengeService: OtpChallengeService,
    private readonly authTokenService: AuthTokenService,
    private readonly auth0: Auth0ManagementClient,
  ) {}

  async requestOtp(dto: RequestOtpDto): Promise<RequestOtpResponseDto> {
    if (!dto.phoneNumber && !dto.email) {
      throw new BadRequestException("Provide a phone number or an email address.");
    }

    const resolved = await this.resolveIdentifiers(dto.phoneNumber, dto.email);
    if (!resolved) {
      // No account matched the single identifier given, and this account
      // has never been seen before — the login screen asks for the other
      // one and resubmits with both.
      return { status: "NEEDS_SECOND_IDENTIFIER", missing: dto.phoneNumber ? "email" : "phoneNumber" };
    }

    await this.otpChallengeService.requestSharedChallenge(resolved.phoneNumber, resolved.email);
    return { status: "OTP_SENT" };
  }

  async verifyOtp(dto: VerifyOtpDto): Promise<TokenResponseDto> {
    const resolved = await this.resolveIdentifiers(dto.phoneNumber, dto.email);
    if (!resolved) {
      // Same generic message as any other verify failure (spec §11) — never
      // reveal that the issue was actually "no such account."
      throw new UnauthorizedException("Invalid or expired code.");
    }

    await this.otpChallengeService.verifySharedChallenge(resolved.phoneNumber, resolved.email, dto.code);

    const existingAccount = await this.prisma.account.findUnique({ where: { phoneNumber: resolved.phoneNumber } });

    const { externalUserId, accessToken, refreshToken, expiresIn } = await this.authTokenService.authenticate(
      resolved.phoneNumber,
      existingAccount?.auth0UserId,
    );

    if (!existingAccount) {
      const account = await this.prisma.account.create({
        data: {
          phoneNumber: resolved.phoneNumber,
          email: resolved.email,
          auth0UserId: externalUserId,
          displayName: combineDisplayName(dto.firstName, dto.lastName),
        },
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
      if (existingAccount.email !== resolved.email) data.email = resolved.email;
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

  /// "Continue with Google" (via Auth0's Universal Login,
  /// connection=google-oauth2 — see Auth0ManagementClient). Google/Auth0
  /// already proved the email; a returning account signs in immediately
  /// via the exact same authTokenService.authenticate() every other login
  /// path uses. A never-seen email can't create an Account yet — it still
  /// needs a phone number (Auth0's identity key, Decision D1) — so this
  /// returns a signed ticket instead of creating anything.
  async loginWithGoogle(dto: GoogleAuthDto): Promise<GoogleAuthResponseDto> {
    const { idToken } = await this.auth0.exchangeAuthorizationCode(dto);
    const claims = await this.auth0.verifyIdToken(idToken, dto.clientId);
    if (!claims.email) {
      throw new UnauthorizedException("Your Google account doesn't have an email we can use.");
    }

    const existingAccount = await this.prisma.account.findUnique({ where: { email: claims.email } });
    if (!existingAccount) {
      return { status: "NEEDS_PHONE_NUMBER", ticket: this.signPendingSignupTicket(claims.email, claims.sub), email: claims.email };
    }

    const { accessToken, refreshToken, expiresIn } = await this.authTokenService.authenticate(
      existingAccount.phoneNumber,
      existingAccount.auth0UserId,
    );
    return { status: "SIGNED_IN", accessToken, refreshToken, tokenType: "Bearer", expiresIn };
  }

  /// Finishes a brand-new Google signup once the parent has supplied a
  /// phone number. The email that ends up on the account comes from the
  /// ticket's signature, never from `dto` directly — a caller can't swap
  /// in a different email than the one Google actually verified.
  async completeGoogleSignup(dto: CompleteGoogleSignupDto): Promise<TokenResponseDto> {
    const { email } = this.verifyPendingSignupTicket(dto.ticket);

    const phoneTaken = await this.prisma.account.findUnique({ where: { phoneNumber: dto.phoneNumber } });
    if (phoneTaken) {
      throw new BadRequestException("That phone number is already registered to a different account.");
    }

    const { externalUserId, accessToken, refreshToken, expiresIn } = await this.authTokenService.authenticate(dto.phoneNumber);
    const account = await this.prisma.account.create({
      data: {
        phoneNumber: dto.phoneNumber,
        email,
        auth0UserId: externalUserId,
        displayName: combineDisplayName(dto.firstName, dto.lastName),
      },
    });
    await this.prisma.accountMember.create({
      data: { accountId: account.id, role: "PRIMARY_GUARDIAN" },
    });

    return { accessToken, refreshToken, tokenType: "Bearer", expiresIn };
  }

  /// Short-lived (10 min), server-signed proof that Google/Auth0 verified
  /// this email — carries it across the "add your phone number" round trip
  /// without ever trusting a client-supplied email for account creation.
  private signPendingSignupTicket(email: string, googleSub: string): string {
    const payload: PendingGoogleSignupTicket = { email, googleSub, purpose: "google_signup" };
    return jwt.sign(payload, this.config.get("JWT_DEV_SECRET"), { expiresIn: "10m" });
  }

  private verifyPendingSignupTicket(ticket: string): PendingGoogleSignupTicket {
    try {
      const payload = jwt.verify(ticket, this.config.get("JWT_DEV_SECRET")) as PendingGoogleSignupTicket;
      if (payload.purpose !== "google_signup") {
        throw new Error("wrong ticket purpose");
      }
      return payload;
    } catch {
      throw new UnauthorizedException("This sign-up link has expired. Please try Google sign-in again.");
    }
  }

  /// Both identifiers given (first-time signup that already supplied
  /// both, or a returning parent being explicit) → used as-is. Only one
  /// given → looked up against the existing account so the other side
  /// doesn't need to be typed. No account found for a single identifier →
  /// null, meaning the caller must ask for the missing one.
  private async resolveIdentifiers(phoneNumber?: string, email?: string): Promise<ResolvedIdentifiers | null> {
    if (phoneNumber && email) {
      return { phoneNumber, email };
    }
    const existing = phoneNumber
      ? await this.prisma.account.findUnique({ where: { phoneNumber } })
      : email
        ? await this.prisma.account.findUnique({ where: { email } })
        : null;
    if (!existing) {
      return null;
    }
    return { phoneNumber: existing.phoneNumber, email: existing.email };
  }
}
