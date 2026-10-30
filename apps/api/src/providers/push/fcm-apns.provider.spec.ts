import { fakeAppConfigService } from "../../config/test-config.helper";

// Real FCM/APNs delivery needs live Firebase/Apple credentials — everything
// below mocks the SDKs' module exports directly, mirroring the pattern used
// for azure-foundry.provider.spec.ts (mocking `openai`'s AzureOpenAI export).
const fcmSend = jest.fn();
const initializeAppMock = jest.fn((..._args: unknown[]) => ({ name: "edubell-push" }));
const certMock = jest.fn((account: unknown) => account);
let existingApps: { name: string }[] = [];

jest.mock("firebase-admin/app", () => ({
  initializeApp: (...args: unknown[]) => initializeAppMock(...args),
  cert: (...args: [unknown]) => certMock(...args),
  getApps: () => existingApps,
}));
jest.mock("firebase-admin/messaging", () => ({
  getMessaging: () => ({ send: fcmSend }),
}));

const apnSend = jest.fn();
class FakeNotification {
  topic = "";
  alert: unknown;
  payload: unknown;
}
const apnProviderConstructorCalls: unknown[] = [];
jest.mock("@parse/node-apn", () => ({
  Provider: jest.fn().mockImplementation((options: unknown) => {
    apnProviderConstructorCalls.push(options);
    return { send: apnSend };
  }),
  Notification: jest.fn().mockImplementation(() => new FakeNotification()),
}));

import { FcmApnsPushProvider } from "./fcm-apns.provider";

const FCM_CONFIG = { FCM_SERVICE_ACCOUNT_JSON: JSON.stringify({ project_id: "edubell-test" }) };
const APNS_CONFIG = {
  APNS_KEY_ID: "KEYID12345",
  APNS_TEAM_ID: "TEAMID1234",
  APNS_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\nfake\n-----END PRIVATE KEY-----",
  APNS_BUNDLE_ID: "com.edubell.app",
};

const ANDROID_NOTIFICATION = {
  deviceToken: "android-token-1",
  platform: "android" as const,
  title: "New events to review",
  body: "3 events found — tap to review.",
  data: { documentId: "doc-1" },
};

const IOS_NOTIFICATION = { ...ANDROID_NOTIFICATION, deviceToken: "ios-token-1", platform: "ios" as const };

describe("FcmApnsPushProvider (real, credential-gated)", () => {
  beforeEach(() => {
    fcmSend.mockReset();
    apnSend.mockReset();
    initializeAppMock.mockClear();
    apnProviderConstructorCalls.length = 0;
    existingApps = [];
  });

  it("throws a readable error when neither FCM nor APNs credentials are set", async () => {
    const provider = new FcmApnsPushProvider(fakeAppConfigService({}));
    await expect(provider.send(ANDROID_NOTIFICATION)).rejects.toThrow(/neither FCM nor APNs/);
  });

  it("sends to FCM for an android recipient and returns the message id", async () => {
    fcmSend.mockResolvedValue("projects/edubell/messages/abc123");
    const provider = new FcmApnsPushProvider(fakeAppConfigService(FCM_CONFIG));

    const result = await provider.send(ANDROID_NOTIFICATION);

    expect(result).toEqual({ success: true, providerMessageId: "projects/edubell/messages/abc123" });
    expect(fcmSend).toHaveBeenCalledWith({
      token: "android-token-1",
      notification: { title: ANDROID_NOTIFICATION.title, body: ANDROID_NOTIFICATION.body },
      data: ANDROID_NOTIFICATION.data,
    });
  });

  it("reuses one Firebase app across multiple android sends rather than re-initializing", async () => {
    fcmSend.mockResolvedValue("msg-1");
    const provider = new FcmApnsPushProvider(fakeAppConfigService(FCM_CONFIG));

    await provider.send(ANDROID_NOTIFICATION);
    await provider.send(ANDROID_NOTIFICATION);

    expect(initializeAppMock).toHaveBeenCalledTimes(1);
  });

  it("reports a failed FCM send as success: false rather than throwing", async () => {
    fcmSend.mockRejectedValue(new Error("registration-token-not-registered"));
    const provider = new FcmApnsPushProvider(fakeAppConfigService(FCM_CONFIG));

    const result = await provider.send(ANDROID_NOTIFICATION);

    expect(result).toEqual({ success: false, error: "registration-token-not-registered" });
  });

  it("reports success: false for an android recipient when only APNs credentials are configured", async () => {
    const provider = new FcmApnsPushProvider(fakeAppConfigService(APNS_CONFIG));

    const result = await provider.send(ANDROID_NOTIFICATION);

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/FCM_SERVICE_ACCOUNT_JSON/);
  });

  it("sends to APNs for an ios recipient with the configured bundle id as topic", async () => {
    apnSend.mockResolvedValue({ sent: [{ device: "ios-token-1" }], failed: [] });
    const provider = new FcmApnsPushProvider(fakeAppConfigService(APNS_CONFIG));

    const result = await provider.send(IOS_NOTIFICATION);

    expect(result).toEqual({ success: true });
    expect(apnSend).toHaveBeenCalledWith(expect.objectContaining({ topic: "com.edubell.app" }), "ios-token-1");
    expect(apnProviderConstructorCalls[0]).toEqual({
      token: { key: APNS_CONFIG.APNS_PRIVATE_KEY, keyId: APNS_CONFIG.APNS_KEY_ID, teamId: APNS_CONFIG.APNS_TEAM_ID },
      production: true,
    });
  });

  it("reports an APNs rejection reason as success: false rather than throwing", async () => {
    apnSend.mockResolvedValue({ sent: [], failed: [{ device: "ios-token-1", response: { reason: "BadDeviceToken" } }] });
    const provider = new FcmApnsPushProvider(fakeAppConfigService(APNS_CONFIG));

    const result = await provider.send(IOS_NOTIFICATION);

    expect(result).toEqual({ success: false, error: "BadDeviceToken" });
  });

  it("reports success: false for an ios recipient when only FCM credentials are configured", async () => {
    const provider = new FcmApnsPushProvider(fakeAppConfigService(FCM_CONFIG));

    const result = await provider.send(IOS_NOTIFICATION);

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/APNs credentials/);
  });

  it("sendBatch dispatches each notification independently, mixing platforms", async () => {
    fcmSend.mockResolvedValue("msg-android");
    apnSend.mockResolvedValue({ sent: [{ device: "ios-token-1" }], failed: [] });
    const provider = new FcmApnsPushProvider(fakeAppConfigService({ ...FCM_CONFIG, ...APNS_CONFIG }));

    const results = await provider.sendBatch([ANDROID_NOTIFICATION, IOS_NOTIFICATION]);

    expect(results).toEqual([{ success: true, providerMessageId: "msg-android" }, { success: true }]);
  });
});
