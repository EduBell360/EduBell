import { Platform } from "react-native";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { apiClient } from "./client";

/// The async Inbox feature's push nudge — shows a system notification even
/// while the app is foregrounded, which is otherwise suppressed by
/// default. Set once at module load (not inside a component) per Expo's
/// own guidance.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

/// Whether the custom "why we want notifications" soft-ask (see
/// NotificationPermissionModal) is worth showing right now — only when
/// there's real push capability (a simulator/emulator never has one) and
/// the OS permission has genuinely never been decided yet. Once a parent
/// has granted or denied it (via our modal's "Allow", or previously through
/// some other path), the real OS status stops being "undetermined" and this
/// returns false forever after — there's nothing our own modal can add once
/// the decision is already made (a denial can only be reversed from
/// Settings, which the modal's own copy already points to).
export async function shouldPromptForNotificationPermission(): Promise<boolean> {
  if (!Device.isDevice) return false;
  const { status } = await Notifications.getPermissionsAsync();
  return status === "undetermined";
}

/// Requests permission and registers this device's *native* push token
/// (FCM registration token on Android, raw APNs hex token on iOS) with the
/// backend — deliberately NOT `getExpoPushTokenAsync()`'s Expo-relay token,
/// since apps/api's real provider (FcmApnsPushProvider) talks to FCM/APNs
/// directly, not through Expo's push service. A simulator/emulator has no
/// real push capability, so this silently no-ops there rather than
/// throwing — the console-provider dev flow doesn't depend on a real
/// token existing.
export async function registerForPushNotificationsAsync(): Promise<void> {
  if (!Device.isDevice) return;

  const existing = await Notifications.getPermissionsAsync();
  let status = existing.status;
  if (status !== "granted") {
    const requested = await Notifications.requestPermissionsAsync();
    status = requested.status;
  }
  if (status !== "granted") return;

  const token = await Notifications.getDevicePushTokenAsync();
  const platform = token.type === "ios" || token.type === "android" ? token.type : Platform.OS;
  if (platform !== "ios" && platform !== "android") return;

  await apiClient.post("/notifications/device-token", { token: String(token.data), platform });
}
