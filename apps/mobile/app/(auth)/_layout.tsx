import { useEffect } from "react";
import { Stack, router } from "expo-router";
import { colors, typography } from "@edubell/ui";
import { useAuth } from "../../src/store/auth-context";

/// A parent who is already logged in (e.g. deep-links back to /login) is
/// bounced straight to List View (the landing tab) rather than shown the
/// login form again.
export default function AuthLayout() {
  const { status } = useAuth();

  useEffect(() => {
    if (status === "authenticated") {
      router.replace("/(app)/(tabs)/list");
    }
  }, [status]);

  return (
    <Stack
      screenOptions={{
        headerShown: true,
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.text,
        headerTitleStyle: { ...typography.heading },
        headerBackButtonDisplayMode: "minimal",
      }}
    >
      <Stack.Screen name="login" options={{ title: "Log in" }} />
      <Stack.Screen name="signup" options={{ title: "Sign up" }} />
      <Stack.Screen name="otp-verify" options={{ title: "Verify OTP" }} />
      <Stack.Screen name="google-complete" options={{ title: "Sign up" }} />
    </Stack>
  );
}
