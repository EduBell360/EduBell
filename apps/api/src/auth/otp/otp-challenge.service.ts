import { Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import * as bcrypt from "bcrypt";
import { randomInt } from "node:crypto";
import { OtpChannel } from "@edubell/shared-types";
import { AppConfigService } from "../../config/app-config.service";
import { PrismaService } from "../../database/prisma.service";
import { OTP_PROVIDER, type OTPProvider } from "../../providers/otp/otp-provider.interface";
import { EMAIL_PROVIDER, type EmailProvider } from "../../providers/email/email-provider.interface";

const BCRYPT_ROUNDS = 10;

type OtpChallengeRow = Awaited<ReturnType<PrismaService["otpChallenge"]["create"]>>;

/// Owns the entire OTP challenge/response lifecycle — generation, hashing,
/// storage, verification, attempt-limiting — independently of which vendor
/// actually delivers each code (that's OTPProvider's/EmailProvider's only
/// job, per Decision D1). Only a bcrypt hash + TTL is ever persisted
/// (otp_challenges table); the raw code exists in memory just long enough
/// to hash it and hand it to the providers, and is never logged (spec
/// §11/§52 — see MockOTPProvider/ConsoleEmailProvider).
///
/// Shared-OTP auth: a single code is generated per login attempt and
/// delivered via BOTH channels (SMS to the phone, email to the address) —
/// two challenge rows are stored (one per channel, scoped by
/// (identifier, channel)) but they carry the *same* code hash. A parent
/// only needs to check whichever inbox/phone they actually have on hand;
/// entering that one code verifies against either row.
@Injectable()
export class OtpChallengeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    @Inject(OTP_PROVIDER) private readonly otpProvider: OTPProvider,
    @Inject(EMAIL_PROVIDER) private readonly emailProvider: EmailProvider,
  ) {}

  async requestSharedChallenge(phoneNumber: string, email: string): Promise<void> {
    const codeLength = this.config.get("OTP_CODE_LENGTH");
    const ttlSeconds = this.config.get("OTP_TTL_SECONDS");

    const code = this.generateCode(codeLength);
    const codeHash = await bcrypt.hash(code, BCRYPT_ROUNDS);
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

    await Promise.all([
      this.prisma.otpChallenge.create({
        data: { identifier: phoneNumber, channel: OtpChannel.PHONE, codeHash, attemptCount: 0, consumedAt: null, expiresAt },
      }),
      this.prisma.otpChallenge.create({
        data: { identifier: email, channel: OtpChannel.EMAIL, codeHash, attemptCount: 0, consumedAt: null, expiresAt },
      }),
    ]);

    const expiry = `This code expires in ${Math.round(ttlSeconds / 60)} minutes. If you did not request it, you can safely ignore this email.`;
    await Promise.all([
      this.otpProvider.sendOTP(phoneNumber, code),
      this.emailProvider.sendMessage({
        to: email,
        // Gmail offers "Copy code" by spotting the code itself (there is no
        // markup for it), so keep it in the subject and alone on its line.
        subject: `Your EduBell verification code: ${code}`,
        text: `Your EduBell verification code is:\n\n${code}\n\n${expiry}`,
        html:
          `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:24px;color:#1f2937">` +
          `<p>Your EduBell verification code is:</p>` +
          `<p style="font-size:32px;line-height:40px;font-weight:bold;letter-spacing:4px">${code}</p>` +
          `<p>${expiry}</p></div>`,
      }),
    ]);
  }

  /// Verifies `code` against whichever of the (phoneNumber, EMAIL email)
  /// challenge pair is still valid — a parent who only checked their email
  /// (or only their SMS) still succeeds, since both rows share the same
  /// code. Throws UnauthorizedException with a deliberately generic message
  /// on any failure (unknown identifier, expired, wrong code, too many
  /// attempts) — never reveal which case it was. On success, both rows are
  /// consumed together so the other channel's copy can't be replayed later.
  async verifySharedChallenge(phoneNumber: string, email: string, code: string): Promise<void> {
    const maxAttempts = this.config.get("OTP_MAX_ATTEMPTS");
    const genericError = () => new UnauthorizedException("Invalid or expired code.");

    const [phoneChallenge, emailChallenge] = await Promise.all([
      this.prisma.otpChallenge.findFirst({
        where: { identifier: phoneNumber, channel: OtpChannel.PHONE, consumedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.otpChallenge.findFirst({
        where: { identifier: email, channel: OtpChannel.EMAIL, consumedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const candidates = [phoneChallenge, emailChallenge].filter((c): c is OtpChallengeRow => c !== null);
    if (candidates.length === 0) {
      throw genericError();
    }

    const unlocked = candidates.filter((c) => c.attemptCount < maxAttempts);
    if (unlocked.length === 0) {
      throw genericError();
    }

    let matched = false;
    for (const candidate of unlocked) {
      if (await bcrypt.compare(code, candidate.codeHash)) {
        matched = true;
        break;
      }
    }

    if (!matched) {
      await Promise.all(
        unlocked.map((c) => this.prisma.otpChallenge.update({ where: { id: c.id }, data: { attemptCount: { increment: 1 } } })),
      );
      throw genericError();
    }

    await Promise.all(
      candidates.map((c) => this.prisma.otpChallenge.update({ where: { id: c.id }, data: { consumedAt: new Date() } })),
    );
  }

  /// Uniformly distributed via crypto.randomInt (spec §11 — this is a
  /// security-sensitive value, not something Math.random should generate).
  private generateCode(length: number): string {
    const max = 10 ** length;
    const value = randomInt(0, max);
    return value.toString().padStart(length, "0");
  }
}
