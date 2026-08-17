import { Injectable, Logger } from "@nestjs/common";
import type { WhatsAppMessage, WhatsAppProvider } from "./whatsapp-provider.interface";

/// Dev-only WhatsAppProvider — logs the message instead of sending it (user
/// decision: mock everything for now). Lets Part 27's weekly-summary job be
/// built and verified end-to-end without a WhatsApp Business API account.
@Injectable()
export class ConsoleWhatsAppProvider implements WhatsAppProvider {
  private readonly logger = new Logger(ConsoleWhatsAppProvider.name);

  async sendMessage(message: WhatsAppMessage): Promise<{ providerMessageId?: string }> {
    this.logger.log(`[ConsoleWhatsAppProvider] to=${message.to}\n${message.text}`);
    return { providerMessageId: undefined };
  }
}
