import { Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import * as bcrypt from "bcrypt";
import { randomInt } from "node:crypto";
import { OtpChannel } from "@edubell/shared-types";
import { AppConfigService } from "../../config/app-config.service";
import { PrismaService } from "../../database/prisma.service";
import { OTP_PROVIDER, type OTPProvider } from "../../providers/otp/otp-provider.interface";
import { EMAIL_PROVIDER, type EmailProvider } from "../../providers/email/email-provider.interface";

const BCRYPT_ROUNDS = 10;

/// Owns the entire OTP challenge/response lifecycle — generation, hashing,
/// storage, verification, attempt-limiting — independently of which vendor
/// actually delivers each code (that's OTPProvider's/EmailProvider's only
/// job, per Decision D1). Only a bcrypt hash + TTL is ever persisted
/// (otp_challenges table); the raw code exists in memory just long enough
/// to hash it and hand it to the provider, and is never logged (spec
/// §11/§52 — see MockOTPProvider/ConsoleEmailProvider).
///
/// Dual-OTP auth: every challenge is scoped by (identifier, channel) —
/// `identifier` is a phone number for channel=PHONE, an email address for
/// channel=EMAIL. A login attempt creates and independently verifies one
/// challenge per channel; AuthService requires both to succeed.
@Injectable()
export class OtpChallengeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    @Inject(OTP_PROVIDER) private readonly otpProvider: OTPProvider,
    @Inject(EMAIL_PROVIDER) private readonly emailProvider: EmailProvider,
  ) {}

  async requestChallenge(identifier: string, channel: OtpChannel): Promise<void> {
    const codeLength = this.config.get("OTP_CODE_LENGTH");
    const ttlSeconds = this.config.get("OTP_TTL_SECONDS");

    const code = this.generateCode(codeLength);
    const codeHash = await bcrypt.hash(code, BCRYPT_ROUNDS);

    await this.prisma.otpChallenge.create({
      data: {
        identifier,
        channel,
        codeHash,
        attemptCount: 0,
        consumedAt: null,
        expiresAt: new Date(Date.now() + ttlSeconds * 1000),
      },
    });

    if (channel === OtpChannel.EMAIL) {
      await this.emailProvider.sendMessage({
        to: identifier,
        subject: "Your EduBell verification code",
        text: `Your EduBell verification code is ${code}. It expires in ${Math.round(ttlSeconds / 60)} minutes.`,
      });
    } else {
      await this.otpProvider.sendOTP(identifier, code);
    }
  }

  /// Verifies `code` against the most recent unconsumed, unexpired challenge
  /// for (identifier, channel). Throws UnauthorizedException with a
  /// deliberately generic message on any failure (unknown identifier,
  /// expired, wrong code, too many attempts) — never reveal which case it
  /// was, to avoid leaking whether a phone number/email has an account. A
  /// correctly-entered code is marked consumed immediately, even if the
  /// *other* channel's code later fails to verify (standard multi-factor
  /// behavior — each factor is single-use on its own, regardless of overall
  /// login outcome).
  async verifyChallenge(identifier: string, channel: OtpChannel, code: string): Promise<void> {
    const maxAttempts = this.config.get("OTP_MAX_ATTEMPTS");
    const genericError = () => new UnauthorizedException("Invalid or expired code.");

    const challenge = await this.prisma.otpChallenge.findFirst({
      where: { identifier, channel, consumedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
    });

    if (!challenge) {
      throw genericError();
    }

    if (challenge.attemptCount >= maxAttempts) {
      throw genericError();
    }

    const matches = await bcrypt.compare(code, challenge.codeHash);
    if (!matches) {
      await this.prisma.otpChallenge.update({
        where: { id: challenge.id },
        data: { attemptCount: { increment: 1 } },
      });
      throw genericError();
    }

    await this.prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: { consumedAt: new Date() },
    });
  }

  /// Uniformly distributed via crypto.randomInt (spec §11 — this is a
  /// security-sensitive value, not something Math.random should generate).
  private generateCode(length: number): string {
    const max = 10 ** length;
    const value = randomInt(0, max);
    return value.toString().padStart(length, "0");
  }
}
