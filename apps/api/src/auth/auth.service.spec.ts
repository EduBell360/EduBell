import { BadRequestException, UnauthorizedException } from "@nestjs/common";
import { fakeAppConfigService } from "../config/test-config.helper";
import { FakePrismaService } from "../database/test-prisma.helper";
import { AuthService } from "./auth.service";
import { AuthTokenService } from "./token/auth-token.service";
import { LocalTokenService } from "./token/local-token.service";
import { Auth0ManagementClient } from "./token/auth0-management.client";
import { OtpChallengeService } from "./otp/otp-challenge.service";
import type { EmailMessage, EmailProvider } from "../providers/email/email-provider.interface";
import type { OTPProvider } from "../providers/otp/otp-provider.interface";

const CONFIG = fakeAppConfigService({
  AUTH_MODE: "local",
  JWT_DEV_SECRET: "test-secret",
  JWT_ACCESS_TOKEN_TTL_SECONDS: 3600,
  JWT_REFRESH_TOKEN_TTL_SECONDS: 2_592_000,
  OTP_CODE_LENGTH: 6,
  OTP_TTL_SECONDS: 300,
  OTP_MAX_ATTEMPTS: 5,
});

function buildService(prisma = new FakePrismaService()) {
  const sentCodes: string[] = [];
  const otpProvider: OTPProvider = {
    sendOTP: async (_phone, code) => {
      sentCodes.push(code);
    },
  };
  const emailProvider: EmailProvider = { sendMessage: async (_m: EmailMessage) => ({ providerMessageId: undefined }) };
  const otpChallengeService = new OtpChallengeService(prisma as never, CONFIG, otpProvider, emailProvider);
  const localToken = new LocalTokenService(CONFIG);
  const auth0 = new Auth0ManagementClient(CONFIG);
  const authTokenService = new AuthTokenService(CONFIG, localToken, auth0);
  const authService = new AuthService(prisma as never, CONFIG, otpChallengeService, authTokenService, auth0);
  return { authService, prisma, auth0, sentCodes };
}

describe("AuthService — Google sign-in (loginWithGoogle / completeGoogleSignup)", () => {
  const GOOGLE_DTO = { code: "auth-code", codeVerifier: "verifier", redirectUri: "edubell://redirect", clientId: "native-client-id" };

  function stubGoogleIdentity(auth0: Auth0ManagementClient, email: string, sub = "google-oauth2|12345") {
    jest.spyOn(auth0, "exchangeAuthorizationCode").mockResolvedValue({ idToken: "fake-id-token" });
    jest.spyOn(auth0, "verifyIdToken").mockResolvedValue({ sub, email, emailVerified: true });
  }

  it("signs a returning account in directly when the Google email already matches one", async () => {
    const { authService, prisma, auth0 } = buildService();
    await prisma.account.create({
      data: { phoneNumber: "+919876543210", email: "priya@example.com", auth0UserId: "local|existing", displayName: null, status: "ACTIVE", deletedAt: null },
    });
    stubGoogleIdentity(auth0, "priya@example.com");

    const result = await authService.loginWithGoogle(GOOGLE_DTO);

    expect(result.status).toBe("SIGNED_IN");
    expect(result.accessToken).toBeDefined();
    expect(result.ticket).toBeUndefined();
  });

  it("returns NEEDS_PHONE_NUMBER with a ticket, and creates no account, for a never-seen Google email", async () => {
    const { authService, prisma, auth0 } = buildService();
    stubGoogleIdentity(auth0, "new.parent@example.com");

    const result = await authService.loginWithGoogle(GOOGLE_DTO);

    expect(result.status).toBe("NEEDS_PHONE_NUMBER");
    expect(result.email).toBe("new.parent@example.com");
    expect(result.ticket).toBeDefined();
    expect(await prisma.account.count()).toBe(0);
  });

  it("completeGoogleSignup creates the account using the ticket's email, not any client-supplied one", async () => {
    const { authService, prisma, auth0 } = buildService();
    stubGoogleIdentity(auth0, "new.parent@example.com");
    const { ticket } = await authService.loginWithGoogle(GOOGLE_DTO);

    const tokens = await authService.completeGoogleSignup({ ticket: ticket!, phoneNumber: "+919876500000" });

    expect(tokens.accessToken).toBeDefined();
    const account = await prisma.account.findUnique({ where: { phoneNumber: "+919876500000" } });
    expect(account?.email).toBe("new.parent@example.com");
  });

  it("completeGoogleSignup combines firstName/lastName into displayName", async () => {
    const { authService, prisma, auth0 } = buildService();
    stubGoogleIdentity(auth0, "new.parent@example.com");
    const { ticket } = await authService.loginWithGoogle(GOOGLE_DTO);

    await authService.completeGoogleSignup({ ticket: ticket!, phoneNumber: "+919876500000", firstName: "Priya", lastName: "Sharma" });

    const account = await prisma.account.findUnique({ where: { phoneNumber: "+919876500000" } });
    expect(account?.displayName).toBe("Priya Sharma");
  });

  it("rejects completeGoogleSignup if the phone number is already registered to a different account", async () => {
    const { authService, prisma, auth0 } = buildService();
    await prisma.account.create({
      data: { phoneNumber: "+919876500000", email: "someone.else@example.com", auth0UserId: "local|taken", displayName: null, status: "ACTIVE", deletedAt: null },
    });
    stubGoogleIdentity(auth0, "new.parent@example.com");
    const { ticket } = await authService.loginWithGoogle(GOOGLE_DTO);

    await expect(authService.completeGoogleSignup({ ticket: ticket!, phoneNumber: "+919876500000" })).rejects.toThrow(
      BadRequestException,
    );
  });

  it("rejects a tampered or expired ticket", async () => {
    const { authService } = buildService();
    await expect(authService.completeGoogleSignup({ ticket: "not-a-real-ticket", phoneNumber: "+919876500000" })).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it("rejects a Google identity with no email", async () => {
    const { authService, auth0 } = buildService();
    jest.spyOn(auth0, "exchangeAuthorizationCode").mockResolvedValue({ idToken: "fake-id-token" });
    jest.spyOn(auth0, "verifyIdToken").mockResolvedValue({ sub: "google-oauth2|12345", email: undefined, emailVerified: false });

    await expect(authService.loginWithGoogle(GOOGLE_DTO)).rejects.toThrow(UnauthorizedException);
  });
});

describe("AuthService — verifyOtp name collection on signup", () => {
  it("sets displayName from firstName + lastName when creating a brand-new account", async () => {
    const { authService, prisma, sentCodes } = buildService();
    await authService.requestOtp({ phoneNumber: "+919876543210", email: "priya@example.com" });
    const code = sentCodes[sentCodes.length - 1];

    await authService.verifyOtp({
      phoneNumber: "+919876543210",
      email: "priya@example.com",
      code,
      firstName: "Priya",
      lastName: "Sharma",
    });

    const account = await prisma.account.findUnique({ where: { phoneNumber: "+919876543210" } });
    expect(account?.displayName).toBe("Priya Sharma");
  });

  it("sets displayName from firstName alone when lastName is omitted", async () => {
    const { authService, prisma, sentCodes } = buildService();
    await authService.requestOtp({ phoneNumber: "+919876543210", email: "priya@example.com" });
    const code = sentCodes[sentCodes.length - 1];

    await authService.verifyOtp({ phoneNumber: "+919876543210", email: "priya@example.com", code, firstName: "Priya" });

    const account = await prisma.account.findUnique({ where: { phoneNumber: "+919876543210" } });
    expect(account?.displayName).toBe("Priya");
  });

  it("leaves displayName null when no name is given", async () => {
    const { authService, prisma, sentCodes } = buildService();
    await authService.requestOtp({ phoneNumber: "+919876543210", email: "priya@example.com" });
    const code = sentCodes[sentCodes.length - 1];

    await authService.verifyOtp({ phoneNumber: "+919876543210", email: "priya@example.com", code });

    const account = await prisma.account.findUnique({ where: { phoneNumber: "+919876543210" } });
    expect(account?.displayName).toBeNull();
  });

  it("never overwrites a returning account's existing displayName even if firstName/lastName are resubmitted", async () => {
    const { authService, prisma, sentCodes } = buildService();
    await authService.requestOtp({ phoneNumber: "+919876543210", email: "priya@example.com" });
    const firstCode = sentCodes[sentCodes.length - 1];
    await authService.verifyOtp({
      phoneNumber: "+919876543210",
      email: "priya@example.com",
      code: firstCode,
      firstName: "Priya",
      lastName: "Sharma",
    });

    await authService.requestOtp({ phoneNumber: "+919876543210" });
    const secondCode = sentCodes[sentCodes.length - 1];
    await authService.verifyOtp({ phoneNumber: "+919876543210", code: secondCode, firstName: "SomeoneElse" });

    const account = await prisma.account.findUnique({ where: { phoneNumber: "+919876543210" } });
    expect(account?.displayName).toBe("Priya Sharma");
  });
});
