import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Button, TextField, colors, radius, spacing, typography } from "@edubell/ui";
import { GoogleSignInButton } from "../../src/components/GoogleSignInButton";
import { IdentifierOtpForm, OrDivider } from "../../src/components/IdentifierOtpForm";

/// Signup screen — the entry point for a parent who's never used EduBell
/// before. Two steps: name first (firstName required, lastName optional —
/// mirrors the Add Child screen's own firstName/lastName pattern), then
/// the same smart IdentifierOtpForm login.tsx uses. firstName/lastName
/// only ever get used server-side the one time this OTP verification
/// actually creates a brand-new account (AuthService.verifyOtp) — carried
/// there as extra route params (see IdentifierOtpForm's extraVerifyParams).
/// "Continue with Google" skips both steps — a brand-new Google identity
/// collects its own name on google-complete.tsx instead.
export default function SignupScreen() {
  const [step, setStep] = useState<"name" | "identifier">("name");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [nameError, setNameError] = useState<string | undefined>();
  const [googleError, setGoogleError] = useState<string | undefined>();

  function handleContinue() {
    if (!firstName.trim()) {
      setNameError("First name is required.");
      return;
    }
    setNameError(undefined);
    setStep("identifier");
  }

  const extraVerifyParams: Record<string, string> = { firstName: firstName.trim() };
  if (lastName.trim()) extraVerifyParams.lastName = lastName.trim();

  return (
    <View style={styles.container}>
      <View style={styles.brandMark}>
        <Ionicons name="school" size={30} color={colors.primaryText} />
      </View>

      {step === "name" ? (
        <>
          <Text style={styles.heading}>Create your account</Text>
          <Text style={styles.subheading}>Let's start with your name</Text>

          <TextField label="First name" placeholder="Priya" value={firstName} onChangeText={setFirstName} error={nameError} />
          <TextField label="Last name (optional)" placeholder="Sharma" value={lastName} onChangeText={setLastName} />

          <Button label="Continue" onPress={handleContinue} disabled={!firstName.trim()} />

          <OrDivider />
          <GoogleSignInButton onError={setGoogleError} />
          {googleError ? <Text style={styles.error}>{googleError}</Text> : null}

          <View style={styles.footerRow}>
            <Text style={styles.footerText}>Already have an account?</Text>
            <Button label="Log in" variant="ghost" onPress={() => router.push("/(auth)/login")} />
          </View>
        </>
      ) : (
        <>
          <Text style={styles.heading}>Hi {firstName.trim()} 👋</Text>
          <Text style={styles.subheading}>Enter your phone number or email — we'll text or email you a code</Text>

          <IdentifierOtpForm extraVerifyParams={extraVerifyParams} />

          <View style={styles.footerRow}>
            <Button label="Back" variant="ghost" onPress={() => setStep("name")} />
          </View>
        </>
      )}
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
