import { Injectable } from "@nestjs/common";
import { AppConfigService } from "../../config/app-config.service";
import type { WhatsAppMessage, WhatsAppProvider } from "./whatsapp-provider.interface";

/// Real, vendor-agnostic WhatsApp implementation: posts to a configurable HTTP
/// endpoint rather than hard-binding to one Business Solution Provider (spec §7).
/// Code-complete once WHATSAPP_HTTP_ENDPOINT/WHATSAPP_HTTP_API_KEY are set.
@Injectable()
export class ConfigurableHttpWhatsAppProvider implements WhatsAppProvider {
  constructor(private readonly config: AppConfigService) {}

  async sendMessage(_message: WhatsAppMessage): Promise<{ providerMessageId?: string }> {
    const endpoint = this.config.get("WHATSAPP_HTTP_ENDPOINT");
    const apiKey = this.config.get("WHATSAPP_HTTP_API_KEY");
    if (!endpoint || !apiKey) {
      throw new Error(
        "ConfigurableHttpWhatsAppProvider selected (WHATSAPP_PROVIDER=http) but " +
          "WHATSAPP_HTTP_ENDPOINT/WHATSAPP_HTTP_API_KEY are not set. See .env.example.",
      );
    }
    throw new Error("ConfigurableHttpWhatsAppProvider.sendMessage not yet implemented — see Part 4.");
  }
}
