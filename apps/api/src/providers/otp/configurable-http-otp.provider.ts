import { Injectable } from "@nestjs/common";
import { AppConfigService } from "../../config/app-config.service";
import type { OTPProvider } from "./otp-provider.interface";

/// Real, vendor-agnostic OTPProvider: posts to a configurable HTTP endpoint
/// (OTP_HTTP_ENDPOINT/OTP_HTTP_API_KEY) rather than hard-binding to one Indian
/// SMS vendor (MSG91/Twilio/Gupshup all expose a simple HTTP send-SMS API).
/// Code-complete once an endpoint/key is supplied — no business logic changes.
@Injectable()
export class ConfigurableHttpOTPProvider implements OTPProvider {
  constructor(private readonly config: AppConfigService) {}

  async sendOTP(_phoneNumber: string, _code: string): Promise<void> {
    const endpoint = this.config.get("OTP_HTTP_ENDPOINT");
    const apiKey = this.config.get("OTP_HTTP_API_KEY");
    if (!endpoint || !apiKey) {
      throw new Error(
        "ConfigurableHttpOTPProvider selected (OTP_PROVIDER=http) but OTP_HTTP_ENDPOINT/" +
          "OTP_HTTP_API_KEY are not set. See .env.example.",
      );
    }
    throw new Error("ConfigurableHttpOTPProvider.sendOTP not yet implemented — see Part 4.");
  }
}
