import { Inject, Injectable, NotImplementedException } from "@nestjs/common";
import { PUSH_PROVIDER, type PushNotificationProvider } from "../providers/push/push-provider.interface";
import { WHATSAPP_PROVIDER, type WhatsAppProvider } from "../providers/whatsapp/whatsapp-provider.interface";

/// Part 1: wiring only. Push delivery/scheduling lands in Part 26; the
/// deterministic (non-AI) Friday-night WhatsApp weekly summary lands in
/// Part 27 (spec §42 — never use AI simply to rewrite event information).
@Injectable()
export class NotificationsService {
  constructor(
    @Inject(PUSH_PROVIDER) private readonly pushProvider: PushNotificationProvider,
    @Inject(WHATSAPP_PROVIDER) private readonly whatsAppProvider: WhatsAppProvider,
  ) {}

  async sendWeeklySummary(_accountId: string) {
    throw new NotImplementedException("WhatsApp weekly summary lands in Part 27.");
  }
}
