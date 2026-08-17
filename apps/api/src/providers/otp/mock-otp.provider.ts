import { Injectable } from "@nestjs/common";
import { AppConfigService } from "../../config/app-config.service";
import type { OTPProvider } from "./otp-provider.interface";

/// Dev-only OTPProvider (user decision: mock everything for now). Deliberately
/// bypasses the structured logger entirely and writes straight to stdout —
/// spec §11/§52 forbid ever logging an OTP, and our shared logger's redaction
/// rules would swallow it anyway. This is the ONE sanctioned place a code is
/// ever printed, and only because there is no real SMS vendor to deliver it.
@Injectable()
export class MockOTPProvider implements OTPProvider {
  constructor(private readonly config: AppConfigService) {}

  async sendOTP(phoneNumber: string, code: string): Promise<void> {
    if (this.config.get("NODE_ENV") === "production") {
      throw new Error("MockOTPProvider must never be selected in production (OTP_PROVIDER=mock).");
    }
    const masked = `${"*".repeat(Math.max(phoneNumber.length - 2, 0))}${phoneNumber.slice(-2)}`;
    // eslint-disable-next-line no-console
    console.log(`[MockOTPProvider] DEV ONLY — OTP for ${masked}: ${code}`);
  }
}
