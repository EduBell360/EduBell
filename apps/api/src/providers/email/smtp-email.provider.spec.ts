import { fakeAppConfigService } from "../../config/test-config.helper";
import { SmtpEmailProvider } from "./smtp-email.provider";

// Real nodemailer needs a live SMTP server — everything below mocks
// createTransport directly (constructed lazily inside the provider itself).
const sendMailCalls: unknown[] = [];
const createTransportCalls: unknown[] = [];

jest.mock("nodemailer", () => ({
  createTransport: jest.fn((options: unknown) => {
    createTransportCalls.push(options);
    return {
      sendMail: jest.fn(async (message: unknown) => {
        sendMailCalls.push(message);
        return { messageId: "<fake-message-id@edubell360.com>" };
      }),
    };
  }),
}));

describe("SmtpEmailProvider", () => {
  beforeEach(() => {
    sendMailCalls.length = 0;
    createTransportCalls.length = 0;
  });

  function buildProvider(overrides: Record<string, unknown> = {}): SmtpEmailProvider {
    return new SmtpEmailProvider(
      fakeAppConfigService({
        SMTP_HOST: "smtpout.secureserver.net",
        SMTP_PORT: 587,
        SMTP_USER: "support@edubell360.com",
        SMTP_PASSWORD: "fake-password",
        EMAIL_FROM_ADDRESS: "support@edubell360.com",
        ...overrides,
      }),
    );
  }

  it("throws a readable error listing every missing env var", async () => {
    const provider = new SmtpEmailProvider(fakeAppConfigService({}));
    await expect(provider.sendMessage({ to: "a@b.com", subject: "s", text: "t" })).rejects.toThrow(
      "SMTP_HOST, SMTP_USER, SMTP_PASSWORD, EMAIL_FROM_ADDRESS",
    );
  });

  it("creates the transport with secure=false on port 587 (STARTTLS)", async () => {
    const provider = buildProvider();
    await provider.sendMessage({ to: "parent@example.com", subject: "OTP", text: "123456" });

    expect(createTransportCalls).toEqual([
      {
        host: "smtpout.secureserver.net",
        port: 587,
        secure: false,
        auth: { user: "support@edubell360.com", pass: "fake-password" },
      },
    ]);
  });

  it("creates the transport with secure=true on port 465 (implicit TLS)", async () => {
    const provider = buildProvider({ SMTP_PORT: 465 });
    await provider.sendMessage({ to: "parent@example.com", subject: "OTP", text: "123456" });

    expect(createTransportCalls[0]).toMatchObject({ port: 465, secure: true });
  });

  it("sends with the configured from address and the message's to/subject/text", async () => {
    const provider = buildProvider();
    const result = await provider.sendMessage({ to: "parent@example.com", subject: "Your EduBell code", text: "123456", html: "<p>123456</p>" });

    expect(sendMailCalls).toEqual([
      {
        from: "support@edubell360.com",
        to: "parent@example.com",
        subject: "Your EduBell code",
        text: "123456",
        html: "<p>123456</p>",
      },
    ]);
    expect(result).toEqual({ providerMessageId: "<fake-message-id@edubell360.com>" });
  });

  it("reuses the same transport across multiple sends", async () => {
    const provider = buildProvider();
    await provider.sendMessage({ to: "a@b.com", subject: "s1", text: "t1" });
    await provider.sendMessage({ to: "a@b.com", subject: "s2", text: "t2" });

    expect(createTransportCalls).toHaveLength(1);
    expect(sendMailCalls).toHaveLength(2);
  });
});
