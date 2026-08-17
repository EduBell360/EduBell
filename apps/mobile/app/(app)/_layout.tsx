import { useEffect } from "react";
import { Stack, router } from "expo-router";
import { useAuth } from "../../src/store/auth-context";

/// Guards the entire authenticated area — a signed-out parent hitting any
/// (app) route directly (deep link, stale bookmark, cold start after
/// logout) is bounced to login rather than seeing a 401 from every screen's
/// first API call. Still a plain stack (Part 1's note about a bottom-tab
/// shell stands — deferred past MVP scope for now).
export default function AppLayout() {
  const { status } = useAuth();

  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace("/(auth)/login");
    }
  }, [status]);

  if (status !== "authenticated") {
    return null;
  }

  return (
    <Stack screenOptions={{ headerShown: true }}>
      <Stack.Screen name="dashboard" options={{ title: "Home" }} />
      <Stack.Screen name="calendar" options={{ title: "Calendar" }} />
      <Stack.Screen name="events/index" options={{ title: "Events" }} />
      <Stack.Screen name="events/[id]/index" options={{ title: "Event Details" }} />
      <Stack.Screen name="events/add" options={{ title: "Add Academic Event" }} />
      <Stack.Screen name="events/[id]/edit" options={{ title: "Edit Event" }} />
      <Stack.Screen name="documents/upload" options={{ title: "Upload Document" }} />
      <Stack.Screen name="documents/[id]/status" options={{ title: "Processing Status" }} />
      <Stack.Screen name="documents/[id]/review" options={{ title: "Review Extracted Events" }} />
      <Stack.Screen name="children/index" options={{ title: "Manage Children" }} />
      <Stack.Screen name="children/add" options={{ title: "Add Child" }} />
      <Stack.Screen name="notifications/preferences" options={{ title: "Notification Preferences" }} />
      <Stack.Screen name="settings/index" options={{ title: "Settings" }} />
    </Stack>
  );
}
