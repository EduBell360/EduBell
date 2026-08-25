import { useEffect } from "react";
import { Stack, router } from "expo-router";
import { StyleSheet, View } from "react-native";
import { useAuth } from "../../src/store/auth-context";
import { DrawerProvider } from "../../src/store/drawer-context";
import { AppDrawer } from "../../src/components/AppDrawer";

/// Guards the entire authenticated area — a signed-out parent hitting any
/// (app) route directly (deep link, stale bookmark, cold start after
/// logout) is bounced to login rather than seeing a 401 from every screen's
/// first API call. Every screen renders its own ScreenHeader (headerShown:
/// false here) so the side menu (AppDrawer) can slide in above the whole
/// Stack rather than per-screen.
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
    <DrawerProvider>
      <View style={styles.container}>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="profile/index" />
          <Stack.Screen name="profile/edit" />
          <Stack.Screen name="events/[id]/index" />
          <Stack.Screen name="events/add" />
          <Stack.Screen name="events/[id]/edit" />
          <Stack.Screen name="documents/[id]/status" />
          <Stack.Screen name="documents/[id]/review" />
          <Stack.Screen name="children/add" />
          <Stack.Screen name="children/[id]/edit" />
          <Stack.Screen name="notifications/preferences" />
          <Stack.Screen name="settings/index" />
          <Stack.Screen name="contact-us/index" />
        </Stack>
        <AppDrawer />
      </View>
    </DrawerProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
