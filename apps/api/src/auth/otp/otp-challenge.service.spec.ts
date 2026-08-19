import { UnauthorizedException } from "@nestjs/common";
import { OtpChannel } from "@edubell/shared-types";
import { fakeAppConfigService } from "../../config/test-config.helper";
import { FakePrismaService } from "../../database/test-prisma.helper";
import type { EmailMessage, EmailProvider } from "../../providers/email/email-provider.interface";
import type { OTPProvider } from "../../providers/otp/otp-provider.interface";
import { OtpChallengeService } from "./otp-challenge.service";

const PHONE = "+919876543210";
const EMAIL = "priya@example.com";

function buildService(overrides: { maxAttempts?: number; ttlSeconds?: number } = {}) {
  const prisma = new FakePrismaService();
  const sentCodes: string[] = [];
  const otpProvider: OTPProvider = {
    sendOTP: async (_phone, code) => {
      sentCodes.push(code);
    },
  };
  const emailsSent: EmailMessage[] = [];
  const emailProvider: EmailProvider = {
    sendMessage: async (message) => {
      emailsSent.push(message);
      return { providerMessageId: undefined };
    },
  };
  const service = new OtpChallengeService(
    prisma as never,
    fakeAppConfigService({
      OTP_CODE_LENGTH: 6,
      OTP_TTL_SECONDS: overrides.ttlSeconds ?? 300,
      OTP_MAX_ATTEMPTS: overrides.maxAttempts ?? 5,
    }),
    otpProvider,
    emailProvider,
  );
  return { service, prisma, sentCodes, emailsSent };
}

function extractEmailCode(message: EmailMessage): string {
  const match = message.text.match(/\d{6}/);
  if (!match) throw new Error("no code found in email body");
  return match[0];
}

describe("OtpChallengeService", () => {
  it("requestChallenge(PHONE) stores only a bcrypt hash, never the raw code, and delivers via OTPProvider", async () => {
    const { service, prisma, sentCodes } = buildService();

    await service.requestChallenge(PHONE, OtpChannel.PHONE);

    expect(sentCodes).toHaveLength(1);
    const [code] = sentCodes;
    expect(code).toMatch(/^\d{6}$/);

    const [stored] = prisma.otpChallenge._all();
    expect(stored.identifier).toBe(PHONE);
    expect(stored.channel).toBe("PHONE");
    expect(stored.codeHash).not.toBe(code);
    expect(stored.codeHash.startsWith("$2")).toBe(true); // bcrypt hash prefix
  });

  it("requestChallenge(EMAIL) delivers via EmailProvider instead of OTPProvider", async () => {
    const { service, prisma, sentCodes, emailsSent } = buildService();

    await service.requestChallenge(EMAIL, OtpChannel.EMAIL);

    expect(sentCodes).toHaveLength(0);
    expect(emailsSent).toHaveLength(1);
    expect(emailsSent[0].to).toBe(EMAIL);
    expect(emailsSent[0].subject).toContain("verification code");
    const [stored] = prisma.otpChallenge._all();
    expect(stored.identifier).toBe(EMAIL);
    expect(stored.channel).toBe("EMAIL");
  });

  it("verifyChallenge succeeds with the correct code and marks the challenge consumed", async () => {
    const { service, prisma, sentCodes } = buildService();
    await service.requestChallenge(PHONE, OtpChannel.PHONE);
    const [code] = sentCodes;

    await expect(service.verifyChallenge(PHONE, OtpChannel.PHONE, code)).resolves.toBeUndefined();

    const [stored] = prisma.otpChallenge._all();
    expect(stored.consumedAt).not.toBeNull();
  });

  it("keeps PHONE and EMAIL challenges for the same login attempt fully independent", async () => {
    const { service, sentCodes, emailsSent } = buildService();
    await service.requestChallenge(PHONE, OtpChannel.PHONE);
    await service.requestChallenge(EMAIL, OtpChannel.EMAIL);
    const phoneCode = sentCodes[0];
    const emailCode = extractEmailCode(emailsSent[0]);

    // Neither code can be used to verify the other channel's challenge.
    await expect(service.verifyChallenge(PHONE, OtpChannel.EMAIL, phoneCode)).rejects.toThrow(UnauthorizedException);
    await expect(service.verifyChallenge(EMAIL, OtpChannel.PHONE, emailCode)).rejects.toThrow(UnauthorizedException);

    // Each verifies fine against its own channel.
    await expect(service.verifyChallenge(PHONE, OtpChannel.PHONE, phoneCode)).resolves.toBeUndefined();
    await expect(service.verifyChallenge(EMAIL, OtpChannel.EMAIL, emailCode)).resolves.toBeUndefined();
  });

  it("rejects an incorrect code without revealing why (generic message)", async () => {
    const { service, sentCodes } = buildService();
    await service.requestChallenge(PHONE, OtpChannel.PHONE);
    void sentCodes;

    await expect(service.verifyChallenge(PHONE, OtpChannel.PHONE, "000000")).rejects.toThrow(UnauthorizedException);
    await expect(service.verifyChallenge(PHONE, OtpChannel.PHONE, "000000")).rejects.toThrow(/Invalid or expired code/);
  });

  it("rejects a code for an identifier with no challenge at all, with the same generic message", async () => {
    const { service } = buildService();
    await expect(service.verifyChallenge("+911111111111", OtpChannel.PHONE, "123456")).rejects.toThrow(/Invalid or expired code/);
  });

  it("rejects reuse of an already-consumed challenge", async () => {
    const { service, sentCodes } = buildService();
    await service.requestChallenge(PHONE, OtpChannel.PHONE);
    const [code] = sentCodes;

    await service.verifyChallenge(PHONE, OtpChannel.PHONE, code);
    await expect(service.verifyChallenge(PHONE, OtpChannel.PHONE, code)).rejects.toThrow(UnauthorizedException);
  });

  it("rejects an expired challenge even with the correct code", async () => {
    const { service, prisma, sentCodes } = buildService({ ttlSeconds: -1 }); // already expired at creation
    await service.requestChallenge(PHONE, OtpChannel.PHONE);
    const [code] = sentCodes;
    void prisma;

    await expect(service.verifyChallenge(PHONE, OtpChannel.PHONE, code)).rejects.toThrow(UnauthorizedException);
  });

  it("locks out further attempts once OTP_MAX_ATTEMPTS wrong guesses have been made", async () => {
    const { service, sentCodes } = buildService({ maxAttempts: 2 });
    await service.requestChallenge(PHONE, OtpChannel.PHONE);
    void sentCodes;

    await expect(service.verifyChallenge(PHONE, OtpChannel.PHONE, "000000")).rejects.toThrow();
    await expect(service.verifyChallenge(PHONE, OtpChannel.PHONE, "000000")).rejects.toThrow();
    // Third attempt is locked out even if the caller somehow knew the real code.
    const [code] = sentCodes;
    await expect(service.verifyChallenge(PHONE, OtpChannel.PHONE, code)).rejects.toThrow();
  });
});
