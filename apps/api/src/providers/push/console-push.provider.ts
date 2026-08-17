import { Injectable, Logger } from "@nestjs/common";
import type { PushNotification, PushNotificationProvider, PushSendResult } from "./push-provider.interface";

/// Dev-only PushNotificationProvider — logs instead of calling FCM/APNs (user
/// decision: mock everything for now).
@Injectable()
export class ConsolePushNotificationProvider implements PushNotificationProvider {
  private readonly logger = new Logger(ConsolePushNotificationProvider.name);

  async send(notification: PushNotification): Promise<PushSendResult> {
    this.logger.log(
      `[ConsolePushNotificationProvider] platform=${notification.platform} title="${notification.title}" body="${notification.body}"`,
    );
    return { success: true };
  }

  async sendBatch(notifications: PushNotification[]): Promise<PushSendResult[]> {
    return Promise.all(notifications.map((n) => this.send(n)));
  }
}
