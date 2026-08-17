export interface PushNotification {
  deviceToken: string;
  platform: "ios" | "android";
  title: string;
  body: string;
  data?: Record<string, string>;
}

export interface PushSendResult {
  success: boolean;
  providerMessageId?: string;
  error?: string;
}

/// FCM/APNs abstraction (spec §6, §41).
export interface PushNotificationProvider {
  send(notification: PushNotification): Promise<PushSendResult>;
  sendBatch(notifications: PushNotification[]): Promise<PushSendResult[]>;
}

export const PUSH_PROVIDER = Symbol("PUSH_PROVIDER");
