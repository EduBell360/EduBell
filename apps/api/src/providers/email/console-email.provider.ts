import { Injectable, Logger } from "@nestjs/common";
import type { EmailMessage, EmailProvider } from "./email-provider.interface";

/// Dev-only EmailProvider — logs instead of sending (user decision: mock
/// everything for now). Lets the weekly-summary email mirror be built and
/// verified end-to-end without a transactional-email vendor account.
@Injectable()
export class ConsoleEmailProvider implements EmailProvider {
  private readonly logger = new Logger(ConsoleEmailProvider.name);

  async sendMessage(message: EmailMessage): Promise<{ providerMessageId?: string }> {
    this.logger.log(`[ConsoleEmailProvider] to=${message.to} subject="${message.subject}"\n${message.text}`);
    return { providerMessageId: undefined };
  }
}
