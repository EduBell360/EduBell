import { useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Button, colors, spacing, typography } from "@edubell/ui";
import { GoogleSignInButton } from "../../src/components/GoogleSignInButton";
import { IdentifierOtpForm, OrDivider } from "../../src/components/IdentifierOtpForm";

/// Login screen (spec §39, screen 2). The smart single-identifier OTP form
/// lives in IdentifierOtpForm (shared with signup.tsx) — a parent types
/// ONE thing (phone or email) and the server resolves the rest. "Continue
/// with Google" (GoogleSignInButton) is a second, independent way in,
/// routed through Auth0's Universal Login.
export default function LoginScreen() {
  const [googleError, setGoogleError] = useState<string | undefined>();

  return (
    <View style={styles.container}>
      <Image source={require("../../assets/icon.png")} style={styles.brandMark} />
      <Text style={styles.heading}>Welcome to EduBell 360</Text>
      <Text style={styles.subheading}>Enter your phone number or email</Text>

      <IdentifierOtpForm />

      <OrDivider />
      <GoogleSignInButton onError={setGoogleError} />
      {googleError ? <Text style={styles.error}>{googleError}</Text> : null}

      <View style={styles.footerRow}>
        <Text style={styles.footerText}>New to EduBell?</Text>
        <Button label="Create an account" variant="ghost" onPress={() => router.push("/(auth)/signup")} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    padding: spacing.lg,
    justifyContent: "center",
  },
  brandMark: {
    width: 80,
    height: 80,
    alignSelf: "center",
    marginBottom: spacing.lg,
  },
  heading: {
    ...typography.title,
    color: colors.text,
    marginBottom: spacing.xs,
  },
  subheading: {
    ...typography.body,
    color: colors.textMuted,
    marginBottom: spacing.lg,
  },
  error: {
    ...typography.caption,
    color: colors.danger,
    marginTop: spacing.sm,
    textAlign: "center",
  },
  footerRow: {
    marginTop: spacing.lg,
    alignItems: "center",
  },
  footerText: {
    ...typography.caption,
    color: colors.textMuted,
  },
});
