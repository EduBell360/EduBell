import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Button, TextField, colors, spacing, typography } from "@edubell/ui";
import { useAuth, type OtpIdentifiers } from "../../src/store/auth-context";

/// OTP Verification screen (spec §39, screen 3). Shared-OTP auth: one code
/// is sent via both SMS and email — a parent only needs to check whichever
/// channel they have on hand and enter that single code here. Only
/// whichever identifier(s) the login screen actually collected are passed
/// through as route params (the server resolves the rest — see
/// AuthService.resolveIdentifiers). The API's error message is
/// deliberately generic ("Invalid or expired code.") for any failure
/// reason (spec §11) — this screen just surfaces it as-is.
export default function OtpVerifyScreen() {
  const { phoneNumber, email, firstName, lastName } = useLocalSearchParams<{
    phoneNumber?: string;
    email?: string;
    firstName?: string;
    lastName?: string;
  }>();
  const identifiers: OtpIdentifiers = { phoneNumber: phoneNumber || undefined, email: email || undefined };
  const { verifyOtp, requestOtp } = useAuth();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);

  const contactLine = [phoneNumber, email].filter(Boolean).join(" and ");

  async function handleVerify() {
    setError(undefined);
    setLoading(true);
    try {
      await verifyOtp(identifiers, code, { firstName, lastName });
      router.replace("/(app)/(tabs)/list");
    } catch {
      setError("Invalid or expired code. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    setResending(true);
    setError(undefined);
    setResent(false);
    try {
      await requestOtp(identifiers);
      setResent(true);
    } catch {
      setError("Couldn't resend the code. Please try again.");
    } finally {
      setResending(false);
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Verify it's you</Text>
      <Text style={styles.subheading}>We sent a code to {contactLine || "your phone or email"} — enter it below.</Text>

      <TextField
        label="Verification code"
        placeholder="123456"
        keyboardType="number-pad"
        maxLength={8}
        value={code}
        onChangeText={setCode}
        error={error}
      />

      <Button label="Verify" onPress={handleVerify} loading={loading} disabled={code.length < 4} />
      <View style={styles.resendRow}>
        <Button label={resent ? "Code resent" : "Resend code"} onPress={handleResend} variant="ghost" loading={resending} />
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
  resendRow: {
    marginTop: spacing.sm,
    alignItems: "center",
  },
});
