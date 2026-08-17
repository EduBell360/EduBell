import { UnauthorizedException } from "@nestjs/common";
import { fakeAppConfigService } from "../../config/test-config.helper";
import { FakePrismaService } from "../../database/test-prisma.helper";
import type { OTPProvider } from "../../providers/otp/otp-provider.interface";
import { OtpChallengeService } from "./otp-challenge.service";

const PHONE = "+919876543210";

function buildService(overrides: { maxAttempts?: number; ttlSeconds?: number } = {}) {
  const prisma = new FakePrismaService();
  const sentCodes: string[] = [];
  const otpProvider: OTPProvider = {
    sendOTP: async (_phone, code) => {
      sentCodes.push(code);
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
  );
  return { service, prisma, sentCodes };
}

describe("OtpChallengeService", () => {
  it("requestChallenge stores only a bcrypt hash, never the raw code, and delivers the code via OTPProvider", async () => {
    const { service, prisma, sentCodes } = buildService();

    await service.requestChallenge(PHONE);

    expect(sentCodes).toHaveLength(1);
    const [code] = sentCodes;
    expect(code).toMatch(/^\d{6}$/);

    const [stored] = prisma.otpChallenge._all();
    expect(stored.phoneNumber).toBe(PHONE);
    expect(stored.codeHash).not.toBe(code);
    expect(stored.codeHash.startsWith("$2")).toBe(true); // bcrypt hash prefix
  });

  it("verifyChallenge succeeds with the correct code and marks the challenge consumed", async () => {
    const { service, prisma, sentCodes } = buildService();
    await service.requestChallenge(PHONE);
    const [code] = sentCodes;

    await expect(service.verifyChallenge(PHONE, code)).resolves.toBeUndefined();

    const [stored] = prisma.otpChallenge._all();
    expect(stored.consumedAt).not.toBeNull();
  });

  it("rejects an incorrect code without revealing why (generic message)", async () => {
    const { service, sentCodes } = buildService();
    await service.requestChallenge(PHONE);
    void sentCodes;

    await expect(service.verifyChallenge(PHONE, "000000")).rejects.toThrow(UnauthorizedException);
    await expect(service.verifyChallenge(PHONE, "000000")).rejects.toThrow(/Invalid or expired code/);
  });

  it("rejects a code for a phone number with no challenge at all, with the same generic message", async () => {
    const { service } = buildService();
    await expect(service.verifyChallenge("+911111111111", "123456")).rejects.toThrow(/Invalid or expired code/);
  });

  it("rejects reuse of an already-consumed challenge", async () => {
    const { service, sentCodes } = buildService();
    await service.requestChallenge(PHONE);
    const [code] = sentCodes;

    await service.verifyChallenge(PHONE, code);
    await expect(service.verifyChallenge(PHONE, code)).rejects.toThrow(UnauthorizedException);
  });

  it("rejects an expired challenge even with the correct code", async () => {
    const { service, prisma, sentCodes } = buildService({ ttlSeconds: -1 }); // already expired at creation
    await service.requestChallenge(PHONE);
    const [code] = sentCodes;
    void prisma;

    await expect(service.verifyChallenge(PHONE, code)).rejects.toThrow(UnauthorizedException);
  });

  it("locks out further attempts once OTP_MAX_ATTEMPTS wrong guesses have been made", async () => {
    const { service, sentCodes } = buildService({ maxAttempts: 2 });
    await service.requestChallenge(PHONE);
    void sentCodes;

    await expect(service.verifyChallenge(PHONE, "000000")).rejects.toThrow();
    await expect(service.verifyChallenge(PHONE, "000000")).rejects.toThrow();
    // Third attempt is locked out even if the caller somehow knew the real code.
    const [code] = sentCodes;
    await expect(service.verifyChallenge(PHONE, code)).rejects.toThrow();
  });
});
