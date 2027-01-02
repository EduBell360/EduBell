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
  const sentTo: string[] = [];
  const otpProvider: OTPProvider = {
    sendOTP: async (phone, code) => {
      sentTo.push(phone);
      if (!sentCodes.includes(code)) sentCodes.push(code);
    },
  };
  const emailProvider: EmailProvider = {
    sendMessage: async (message: EmailMessage) => {
      sentTo.push(message.to);
      // A new account's code goes to the email alone.
      const code = /\d{6}/.exec(message.text)![0];
      if (!sentCodes.includes(code)) sentCodes.push(code);
      return { providerMessageId: undefined };
    },
  };
  const otpChallengeService = new OtpChallengeService(prisma as never, CONFIG, otpProvider, emailProvider);
  const localToken = new LocalTokenService(CONFIG);
  const auth0 = new Auth0ManagementClient(CONFIG);
  const authTokenService = new AuthTokenService(CONFIG, localToken, auth0);
  const authService = new AuthService(prisma as never, CONFIG, otpChallengeService, authTokenService, auth0);
  return { authService, prisma, auth0, sentCodes, sentTo };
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

describe("AuthService — a code only ever opens the account whose own phone and email it was sent to", () => {
  const OWNER = { phoneNumber: "+919876543210", email: "priya@example.com" };
  const STRANGER = { phoneNumber: "+919000000000", email: "stranger@example.com" };

  async function buildWithOwner() {
    const built = buildService();
    const owner = await built.prisma.account.create({
      data: { ...OWNER, auth0UserId: "local|owner", displayName: "Priya", status: "ACTIVE", deletedAt: null },
    });
    return { ...built, owner };
  }

  it.each([
    ["the owner's phone with a stranger's email", { phoneNumber: OWNER.phoneNumber, email: STRANGER.email }],
    ["the owner's email with a stranger's phone", { phoneNumber: STRANGER.phoneNumber, email: OWNER.email }],
  ])("sends the code only to the owner for %s, and changes nothing on the account", async (_name, mixed) => {
    const { authService, prisma, owner, sentTo, sentCodes } = await buildWithOwner();

    await authService.requestOtp(mixed);
    expect(sentTo.sort()).toEqual([OWNER.phoneNumber, OWNER.email].sort());

    // The owner, holding the code, still gets in.
    await authService.verifyOtp({ ...mixed, code: sentCodes[0]! });
    expect(await prisma.account.count()).toBe(1);
    expect(await prisma.account.findUnique({ where: { id: owner.id } })).toMatchObject({ ...OWNER, auth0UserId: "local|owner" });
  });

  it("refuses a code from another account's request", async () => {
    const { authService, prisma, sentCodes } = await buildWithOwner();
    await prisma.account.create({ data: { ...STRANGER, auth0UserId: "local|stranger", displayName: null, status: "ACTIVE", deletedAt: null } });

    await authService.requestOtp({ email: STRANGER.email });
    await expect(authService.verifyOtp({ phoneNumber: OWNER.phoneNumber, email: STRANGER.email, code: sentCodes[0]! })).rejects.toThrow(UnauthorizedException);
  });

  it("refuses a code requested with someone's phone before they signed up", async () => {
    const { authService, prisma, sentCodes } = buildService();
    await authService.requestOtp({ phoneNumber: OWNER.phoneNumber, email: STRANGER.email });
    await prisma.account.create({ data: { ...OWNER, auth0UserId: "local|owner", displayName: null, status: "ACTIVE", deletedAt: null } });

    await expect(authService.verifyOtp({ phoneNumber: OWNER.phoneNumber, email: STRANGER.email, code: sentCodes[0]! })).rejects.toThrow(UnauthorizedException);
  });

  it("sends a new account's code only to the email, so nobody signs up with an email they can't read", async () => {
    const { authService, sentTo } = buildService();
    await authService.requestOtp(OWNER);
    expect(sentTo).toEqual([OWNER.email]);
  });

  it("still signs up a new parent, and signs a returning one in with just one of the two", async () => {
    const { authService, prisma, sentCodes } = buildService();
    await authService.requestOtp(OWNER);
    await authService.verifyOtp({ ...OWNER, code: sentCodes[0]! });
    expect(await prisma.account.findUnique({ where: { phoneNumber: OWNER.phoneNumber } })).toMatchObject(OWNER);

    await authService.requestOtp({ email: OWNER.email });
    await expect(authService.verifyOtp({ email: OWNER.email, code: sentCodes[1]! })).resolves.toMatchObject({ tokenType: "Bearer" });
  });
});
