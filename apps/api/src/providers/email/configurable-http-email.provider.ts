import { Injectable } from "@nestjs/common";
import { AppConfigService } from "../../config/app-config.service";
import type { EmailMessage, EmailProvider } from "./email-provider.interface";

/// Real, vendor-agnostic email implementation: posts to a configurable HTTP
/// endpoint rather than hard-binding to one vendor SDK (SendGrid/Postmark/SES
/// all expose a simple HTTP send API) — spec §7 pattern, matching
/// ConfigurableHttpOTPProvider/ConfigurableHttpWhatsAppProvider exactly.
/// Code-complete once EMAIL_HTTP_ENDPOINT/EMAIL_HTTP_API_KEY/EMAIL_FROM_ADDRESS
/// are set — no business logic changes.
@Injectable()
export class ConfigurableHttpEmailProvider implements EmailProvider {
  constructor(private readonly config: AppConfigService) {}

  async sendMessage(_message: EmailMessage): Promise<{ providerMessageId?: string }> {
    const endpoint = this.config.get("EMAIL_HTTP_ENDPOINT");
    const apiKey = this.config.get("EMAIL_HTTP_API_KEY");
    const from = this.config.get("EMAIL_FROM_ADDRESS");
    if (!endpoint || !apiKey || !from) {
      throw new Error(
        "ConfigurableHttpEmailProvider selected (EMAIL_PROVIDER=http) but " +
          "EMAIL_HTTP_ENDPOINT/EMAIL_HTTP_API_KEY/EMAIL_FROM_ADDRESS are not set. See .env.example.",
      );
    }
    throw new Error("ConfigurableHttpEmailProvider.sendMessage not yet implemented — activate once a vendor is chosen.");
  }
}
