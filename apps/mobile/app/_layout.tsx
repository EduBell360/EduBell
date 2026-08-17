import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";

/// Root layout. Real auth-state gating (redirect to (auth) vs (app) based on
/// a stored token) is wired in Part 11 — see src/hooks/useAuth (added then).
/// For now both route groups are reachable so every screen can be smoke-tested.
export default function RootLayout() {
  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(app)" />
      </Stack>
    </>
  );
}
