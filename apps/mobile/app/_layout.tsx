import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider } from "../src/store/auth-context";

/// Root layout. AuthProvider (Part 11) resolves whether a session already
/// exists exactly once on mount; app/index.tsx (the splash screen) is what
/// actually redirects into (auth) or (app) once that's known — every screen
/// underneath can then just read useAuth().status. SafeAreaProvider backs
/// ScreenHeader/AppDrawer's useSafeAreaInsets() (the (app) group renders its
/// own headers rather than the native Stack header — see (app)/_layout.tsx).
export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="(app)" />
        </Stack>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
