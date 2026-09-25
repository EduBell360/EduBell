import { useEffect, useState } from "react";
import { Stack, router, usePathname } from "expo-router";
import { StyleSheet, View } from "react-native";
import * as Notifications from "expo-notifications";
import { useAuth } from "../../src/store/auth-context";
import { DrawerProvider } from "../../src/store/drawer-context";
import { SetupStatusProvider, useSetupStatus } from "../../src/store/setup-status";
import { AppDrawer } from "../../src/components/AppDrawer";
import { NotificationPermissionModal } from "../../src/components/NotificationPermissionModal";
import { registerForPushNotificationsAsync, shouldPromptForNotificationPermission } from "../../src/api/push-notifications";

/// Guards the entire authenticated area — a signed-out parent hitting any
/// (app) route directly (deep link, stale bookmark, cold start after
/// logout) is bounced to login rather than seeing a 401 from every screen's
/// first API call. Every screen renders its own ScreenHeader (headerShown:
/// false here) so the side menu (AppDrawer) can slide in above the whole
/// Stack rather than per-screen.
///
/// SetupStatusProvider wraps the gate itself (AppLayoutGate) rather than
/// sitting inside it, since the provider must be above the component that
/// calls useSetupStatus().
export default function AppLayout() {
  return (
    <SetupStatusProvider>
      <AppLayoutGate />
    </SetupStatusProvider>
  );
}

/// Mandatory first-time setup (parent profile + at least one child) — the
/// single place that redirects an authenticated-but-incomplete parent into
/// /setup/* instead of wherever they were headed. This is defense-in-depth
/// beyond the fresh-login case (app/index.tsx just replaces to
/// (tabs)/list unconditionally on auth): it also catches a deep link or a
/// stale route straight into (tabs) while setup is incomplete, and
/// smart-skips step 1 if only the child is missing.
function AppLayoutGate() {
  const { status } = useAuth();
  const setup = useSetupStatus();
  const pathname = usePathname();
  const [showNotificationModal, setShowNotificationModal] = useState(false);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace("/(auth)/login");
    }
  }, [status]);

  useEffect(() => {
    if (status !== "authenticated" || setup.state === "checking") return;
    const onSetupRoute = pathname.startsWith("/setup");
    if (setup.state !== "complete" && !onSetupRoute) {
      router.replace(setup.state === "needs-profile" ? "/(app)/setup/profile" : "/(app)/setup/child");
    }
  }, [status, setup.state, pathname]);

  // Async Inbox push nudge — only once the account is in a normal,
  // fully-onboarded state (mirrors the setup-redirect effect's own gating
  // above). Registration is best-effort: a denied permission or a
  // simulator with no push capability just means no token gets registered,
  // never a blocking error. The OS permission decision is genuinely
  // undetermined only once ever (per install) — that's the one case worth
  // showing our own explainer (NotificationPermissionModal) first, since the
  // real OS prompt's title/body text can't be customized at all. Already
  // granted/denied skips straight to the direct call, same as before.
  useEffect(() => {
    if (status !== "authenticated" || setup.state !== "complete") return;
    shouldPromptForNotificationPermission()
      .then((shouldPrompt) => {
        if (shouldPrompt) {
          setShowNotificationModal(true);
        } else {
          registerForPushNotificationsAsync().catch(() => {});
        }
      })
      .catch(() => {});
  }, [status, setup.state]);

  function handleAllowNotifications() {
    setShowNotificationModal(false);
    registerForPushNotificationsAsync().catch(() => {});
  }

  // Tapping a "ready for review" notification deep-links straight into
  // that document's Review screen rather than just opening the app.
  useEffect(() => {
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      const documentId = response.notification.request.content.data?.documentId;
      if (typeof documentId === "string") {
        router.push(`/(app)/documents/${documentId}/review`);
      }
    });
    return () => subscription.remove();
  }, []);

  if (status !== "authenticated" || setup.state === "checking") {
    return null;
  }

  return (
    <DrawerProvider>
      <View style={styles.container}>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="profile/index" />
          <Stack.Screen name="profile/edit" />
          <Stack.Screen name="events/[id]/index" />
          <Stack.Screen name="events/add" />
          <Stack.Screen name="events/[id]/edit" />
          <Stack.Screen name="documents/[id]/uploaded" />
          <Stack.Screen name="documents/[id]/status" />
          <Stack.Screen name="documents/[id]/review" />
          <Stack.Screen name="children/add" />
          <Stack.Screen name="children/[id]/edit" />
          <Stack.Screen name="notifications/preferences" />
          <Stack.Screen name="settings/index" />
          <Stack.Screen name="contact-us/index" />
          {/* No way out of these two until setup is complete — no back
              gesture (there's nothing to press, but iOS's edge-swipe still
              works by default unless disabled). */}
          <Stack.Screen name="setup/profile" options={{ gestureEnabled: false }} />
          <Stack.Screen name="setup/child" options={{ gestureEnabled: false }} />
        </Stack>
        <AppDrawer />
      </View>
      <NotificationPermissionModal
        visible={showNotificationModal}
        onAllow={handleAllowNotifications}
        onDismiss={() => setShowNotificationModal(false)}
      />
    </DrawerProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
