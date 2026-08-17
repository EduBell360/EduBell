import { useEffect } from "react";
import { Stack, router } from "expo-router";
import { useAuth } from "../../src/store/auth-context";

/// A parent who is already logged in (e.g. deep-links back to /login) is
/// bounced straight to the dashboard rather than shown the login form again.
export default function AuthLayout() {
  const { status } = useAuth();

  useEffect(() => {
    if (status === "authenticated") {
      router.replace("/(app)/dashboard");
    }
  }, [status]);

  return (
    <Stack screenOptions={{ headerShown: true }}>
      <Stack.Screen name="login" options={{ title: "Log in" }} />
      <Stack.Screen name="otp-verify" options={{ title: "Verify OTP" }} />
    </Stack>
  );
}
