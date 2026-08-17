import { Injectable } from "@nestjs/common";
import { AppConfigService } from "../../config/app-config.service";
import type { PushNotification, PushNotificationProvider, PushSendResult } from "./push-provider.interface";

/// Real FCM/APNs implementation (spec §6, §41). Code-complete once
/// FCM_SERVICE_ACCOUNT_JSON / APNS_* are set — no business logic changes.
@Injectable()
export class FcmApnsPushProvider implements PushNotificationProvider {
  constructor(private readonly config: AppConfigService) {}

  private assertConfigured(): void {
    if (!this.config.get("FCM_SERVICE_ACCOUNT_JSON") && !this.config.get("APNS_KEY_ID")) {
      throw new Error(
        "FcmApnsPushProvider selected (PUSH_PROVIDER=fcm-apns) but neither FCM nor APNs " +
          "credentials are set. See .env.example.",
      );
    }
  }

  async send(_notification: PushNotification): Promise<PushSendResult> {
    this.assertConfigured();
    throw new Error("FcmApnsPushProvider.send not yet implemented — see Part 4/26.");
  }

  async sendBatch(_notifications: PushNotification[]): Promise<PushSendResult[]> {
    this.assertConfigured();
    throw new Error("FcmApnsPushProvider.sendBatch not yet implemented — see Part 4/26.");
  }
}
