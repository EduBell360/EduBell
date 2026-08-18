import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Button, TextField, colors, spacing, typography } from "@edubell/ui";
import { useAuth } from "../../src/store/auth-context";

/// OTP Verification screen (spec §39, screen 3). Wired to POST
/// /api/v1/auth/otp/verify. The API's error message is deliberately generic
/// ("Invalid or expired code.") for any failure reason (spec §11) — this
/// screen just surfaces it as-is rather than guessing which case it was.
export default function OtpVerifyScreen() {
  const { phoneNumber } = useLocalSearchParams<{ phoneNumber: string }>();
  const { verifyOtp, requestOtp } = useAuth();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);

  async function handleVerify() {
    setError(undefined);
    setLoading(true);
    try {
      await verifyOtp(phoneNumber, code);
      router.replace("/(app)/dashboard");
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
      await requestOtp(phoneNumber);
      setResent(true);
    } catch {
      setError("Couldn't resend the code. Please try again.");
    } finally {
      setResending(false);
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Verify your number</Text>
      <Text style={styles.subheading}>Enter the code sent to {phoneNumber}</Text>

      <TextField
        label="6-digit code"
        placeholder="123456"
        keyboardType="number-pad"
        maxLength={6}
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
