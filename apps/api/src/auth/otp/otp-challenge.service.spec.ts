import { UnauthorizedException } from "@nestjs/common";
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
  it("requestSharedChallenge sends the SAME code via both SMS and email, storing only bcrypt hashes", async () => {
    const { service, prisma, sentCodes, emailsSent } = buildService();

    await service.requestSharedChallenge(PHONE, EMAIL);

    expect(sentCodes).toHaveLength(1);
    expect(emailsSent).toHaveLength(1);
    const [smsCode] = sentCodes;
    const emailCode = extractEmailCode(emailsSent[0]);
    expect(smsCode).toBe(emailCode);
    expect(emailsSent[0].to).toBe(EMAIL);

    const rows = prisma.otpChallenge._all();
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.codeHash).not.toBe(smsCode);
      expect(row.codeHash.startsWith("$2")).toBe(true); // bcrypt hash prefix
    }
    // Both rows share the exact same hash (same underlying code+salt).
    expect(rows[0].codeHash).toBe(rows[1].codeHash);
  });

  it("verifySharedChallenge succeeds with the single code and consumes both channel rows", async () => {
    const { service, prisma, sentCodes } = buildService();
    await service.requestSharedChallenge(PHONE, EMAIL);
    const [code] = sentCodes;

    await expect(service.verifySharedChallenge(PHONE, EMAIL, code)).resolves.toBeUndefined();

    const rows = prisma.otpChallenge._all();
    expect(rows.every((r) => r.consumedAt !== null)).toBe(true);
  });

  it("a parent who only checks email (not SMS) can still log in with that same code, and vice versa", async () => {
    const { service, sentCodes } = buildService();
    await service.requestSharedChallenge(PHONE, EMAIL);
    const [code] = sentCodes;

    // Simulates "I only saw the email" / "I only saw the SMS" — either
    // way it's the same code, so verification still succeeds.
    await expect(service.verifySharedChallenge(PHONE, EMAIL, code)).resolves.toBeUndefined();
  });

  it("rejects an incorrect code without revealing why (generic message)", async () => {
    const { service, sentCodes } = buildService();
    await service.requestSharedChallenge(PHONE, EMAIL);
    void sentCodes;

    await expect(service.verifySharedChallenge(PHONE, EMAIL, "000000")).rejects.toThrow(UnauthorizedException);
    await expect(service.verifySharedChallenge(PHONE, EMAIL, "000000")).rejects.toThrow(/Invalid or expired code/);
  });

  it("rejects a code for an identifier pair with no challenge at all, with the same generic message", async () => {
    const { service } = buildService();
    await expect(service.verifySharedChallenge("+911111111111", "nobody@example.com", "123456")).rejects.toThrow(
      /Invalid or expired code/,
    );
  });

  it("rejects reuse of an already-consumed challenge", async () => {
    const { service, sentCodes } = buildService();
    await service.requestSharedChallenge(PHONE, EMAIL);
    const [code] = sentCodes;

    await service.verifySharedChallenge(PHONE, EMAIL, code);
    await expect(service.verifySharedChallenge(PHONE, EMAIL, code)).rejects.toThrow(UnauthorizedException);
  });

  it("rejects an expired challenge even with the correct code", async () => {
    const { service, sentCodes } = buildService({ ttlSeconds: -1 }); // already expired at creation
    await service.requestSharedChallenge(PHONE, EMAIL);
    const [code] = sentCodes;

    await expect(service.verifySharedChallenge(PHONE, EMAIL, code)).rejects.toThrow(UnauthorizedException);
  });

  it("an email-only code proves the email once, and never opens an account", async () => {
    const { service, emailsSent, sentCodes } = buildService();
    await service.requestSharedChallenge(PHONE, EMAIL);
    await service.requestEmailChallenge(EMAIL);
    expect(sentCodes).toHaveLength(1);
    const code = extractEmailCode(emailsSent[1]);

    await expect(service.verifySharedChallenge(PHONE, EMAIL, code)).rejects.toThrow(UnauthorizedException);
    await expect(service.verifyEmailChallenge("other@example.com", code)).rejects.toThrow(UnauthorizedException);
    await expect(service.verifyEmailChallenge(EMAIL, code)).resolves.toBeUndefined();
    await expect(service.verifyEmailChallenge(EMAIL, code)).rejects.toThrow(UnauthorizedException);
  });

  it("locks out further attempts once OTP_MAX_ATTEMPTS wrong guesses have been made", async () => {
    const { service, sentCodes } = buildService({ maxAttempts: 2 });
    await service.requestSharedChallenge(PHONE, EMAIL);

    await expect(service.verifySharedChallenge(PHONE, EMAIL, "000000")).rejects.toThrow();
    await expect(service.verifySharedChallenge(PHONE, EMAIL, "000000")).rejects.toThrow();
    // Third attempt is locked out even if the caller somehow knew the real code.
    const [code] = sentCodes;
    await expect(service.verifySharedChallenge(PHONE, EMAIL, code)).rejects.toThrow();
  });
});
