import { fakeAppConfigService } from "../../config/test-config.helper";
import { MockOTPProvider } from "./mock-otp.provider";

describe("MockOTPProvider", () => {
  it("logs a masked phone number to stdout, never the full number (spec §52)", async () => {
    const provider = new MockOTPProvider(fakeAppConfigService({ NODE_ENV: "development" }));
    const spy = jest.spyOn(console, "log").mockImplementation(() => undefined);

    await provider.sendOTP("+919876543210", "123456");

    expect(spy).toHaveBeenCalledTimes(1);
    const [line] = spy.mock.calls[0];
    expect(line).toContain("123456"); // the code IS shown — there's no real SMS vendor in dev
    expect(line).not.toContain("9876543210"); // but the phone number must still be masked
    expect(line).toMatch(/\*+10/); // only the last 2 digits stay visible

    spy.mockRestore();
  });

  it("refuses to run if NODE_ENV is production — this provider must never be selected there", async () => {
    const provider = new MockOTPProvider(fakeAppConfigService({ NODE_ENV: "production" }));
    await expect(provider.sendOTP("+919876543210", "123456")).rejects.toThrow(/must never be selected in production/);
  });
});
