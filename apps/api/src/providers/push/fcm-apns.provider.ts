import { Injectable, Logger } from "@nestjs/common";
import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getMessaging } from "firebase-admin/messaging";
import * as apn from "@parse/node-apn";
import { AppConfigService } from "../../config/app-config.service";
import type { PushNotification, PushNotificationProvider, PushSendResult } from "./push-provider.interface";

/// Real FCM/APNs implementation (spec §6, §41; the async Inbox feature's push
/// nudge). Android and iOS are two independent delivery paths with their
/// own credentials — a device missing its platform's credentials fails
/// that one send (success: false) rather than throwing and taking the rest
/// of a sendBatch() call down with it. Each vendor client is constructed
/// lazily and once (both SDKs' own guidance: don't recreate the
/// connection/app per notification).
///
/// sendBatch() dispatches each notification individually via send()
/// (Promise.all) rather than using FCM's/APNs' own multicast APIs —
/// PushNotification entries in one batch can carry different title/body
/// per recipient (no caller in this app sends identical content to many
/// devices at once today), and multicast-optimizing an unused path would
/// be exactly the kind of premature abstraction CLAUDE.md warns against.
@Injectable()
export class FcmApnsPushProvider implements PushNotificationProvider {
  private readonly logger = new Logger(FcmApnsPushProvider.name);
  private firebaseApp: App | null = null;
  private apnsProvider: apn.Provider | null = null;

  constructor(private readonly config: AppConfigService) {}

  private assertConfigured(): void {
    if (!this.config.get("FCM_SERVICE_ACCOUNT_JSON") && !this.config.get("APNS_KEY_ID")) {
      throw new Error(
        "FcmApnsPushProvider selected (PUSH_PROVIDER=fcm-apns) but neither FCM nor APNs " +
          "credentials are set. See .env.example.",
      );
    }
  }

  async send(notification: PushNotification): Promise<PushSendResult> {
    this.assertConfigured();
    return notification.platform === "android" ? this.sendAndroid(notification) : this.sendIos(notification);
  }

  async sendBatch(notifications: PushNotification[]): Promise<PushSendResult[]> {
    this.assertConfigured();
    return Promise.all(notifications.map((notification) => this.send(notification)));
  }

  private async sendAndroid(notification: PushNotification): Promise<PushSendResult> {
    if (!this.config.get("FCM_SERVICE_ACCOUNT_JSON")) {
      return { success: false, error: "FCM_SERVICE_ACCOUNT_JSON is not set — cannot deliver to an Android device." };
    }
    try {
      const messageId = await getMessaging(this.getFirebaseApp()).send({
        token: notification.deviceToken,
        notification: { title: notification.title, body: notification.body },
        data: notification.data,
      });
      return { success: true, providerMessageId: messageId };
    } catch (error) {
      this.logger.warn(`FCM send failed: ${error instanceof Error ? error.message : String(error)}`);
      return { success: false, error: error instanceof Error ? error.message : "unknown FCM error" };
    }
  }

  private async sendIos(notification: PushNotification): Promise<PushSendResult> {
    const bundleId = this.config.get("APNS_BUNDLE_ID");
    if (!this.config.get("APNS_KEY_ID") || !this.config.get("APNS_TEAM_ID") || !this.config.get("APNS_PRIVATE_KEY") || !bundleId) {
      return {
        success: false,
        error: "APNs credentials (APNS_KEY_ID/APNS_TEAM_ID/APNS_PRIVATE_KEY/APNS_BUNDLE_ID) are not fully set — cannot deliver to an iOS device.",
      };
    }
    try {
      const apnsNotification = new apn.Notification();
      apnsNotification.topic = bundleId;
      apnsNotification.alert = { title: notification.title, body: notification.body };
      apnsNotification.payload = notification.data ?? {};

      const result = await this.getApnsProvider().send(apnsNotification, notification.deviceToken);
      if (result.sent.length > 0) {
        return { success: true };
      }
      const failure = result.failed[0] as { response?: { reason?: string }; error?: Error } | undefined;
      const reason = failure?.response?.reason ?? failure?.error?.message;
      return { success: false, error: reason ?? "APNs rejected the notification for an unknown reason" };
    } catch (error) {
      this.logger.warn(`APNs send failed: ${error instanceof Error ? error.message : String(error)}`);
      return { success: false, error: error instanceof Error ? error.message : "unknown APNs error" };
    }
  }

  private getFirebaseApp(): App {
    if (!this.firebaseApp) {
      // A second FcmApnsPushProvider instance (e.g. re-created in a test)
      // would otherwise collide with Firebase's own "app already exists"
      // check on this named app.
      const existing = getApps().find((app) => app.name === "edubell-push");
      const serviceAccount = JSON.parse(this.config.get("FCM_SERVICE_ACCOUNT_JSON")!);
      this.firebaseApp = existing ?? initializeApp({ credential: cert(serviceAccount) }, "edubell-push");
    }
    return this.firebaseApp;
  }

  private getApnsProvider(): apn.Provider {
    if (!this.apnsProvider) {
      this.apnsProvider = new apn.Provider({
        token: {
          key: this.config.get("APNS_PRIVATE_KEY")!,
          keyId: this.config.get("APNS_KEY_ID")!,
          teamId: this.config.get("APNS_TEAM_ID")!,
        },
        production: true,
      });
    }
    return this.apnsProvider;
  }
}
