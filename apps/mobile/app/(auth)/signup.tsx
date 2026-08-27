import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Button, colors, radius, spacing, typography } from "@edubell/ui";
import { GoogleSignInButton } from "../../src/components/GoogleSignInButton";
import { IdentifierOtpForm, OrDivider } from "../../src/components/IdentifierOtpForm";

/// Signup screen — the entry point for a parent who's never used EduBell
/// before. Single step: the same smart IdentifierOtpForm login.tsx uses
/// (phone or email, reactively asking for the second one if needed).
/// Deliberately does NOT collect a name here — name is deferred entirely to
/// the mandatory post-login setup/profile.tsx screen, so a brand-new
/// account's displayName is guaranteed blank and the mandatory-setup gate
/// (setup-status.tsx) reliably fires for every real signup. Same reasoning
/// applies to "Continue with Google" → google-complete.tsx, which also no
/// longer asks for a name.
export default function SignupScreen() {
  const [googleError, setGoogleError] = useState<string | undefined>();

  return (
    <View style={styles.container}>
      <View style={styles.brandMark}>
        <Ionicons name="school" size={30} color={colors.primaryText} />
      </View>

      <Text style={styles.heading}>Create your account</Text>
      <Text style={styles.subheading}>Enter your phone number or email — we'll text or email you a code</Text>

      <IdentifierOtpForm />

      <OrDivider />
      <GoogleSignInButton onError={setGoogleError} />
      {googleError ? <Text style={styles.error}>{googleError}</Text> : null}

      <View style={styles.footerRow}>
        <Text style={styles.footerText}>Already have an account?</Text>
        <Button label="Log in" variant="ghost" onPress={() => router.push("/(auth)/login")} />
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
    width: 56,
    height: 56,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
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
