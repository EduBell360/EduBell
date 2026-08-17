import { Stack } from "expo-router";

export default function AuthLayout() {
  return (
    <Stack screenOptions={{ headerShown: true }}>
      <Stack.Screen name="login" options={{ title: "Log in" }} />
      <Stack.Screen name="otp-verify" options={{ title: "Verify OTP" }} />
    </Stack>
  );
}
