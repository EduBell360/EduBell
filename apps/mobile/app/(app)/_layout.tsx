import { Stack } from "expo-router";

/// Part 1: a plain stack so every screen is reachable/testable. Part 13
/// likely upgrades this to a bottom-tab shell (Dashboard/Calendar/Upload/
/// Settings) once the read-side dashboard screens exist for real.
export default function AppLayout() {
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
