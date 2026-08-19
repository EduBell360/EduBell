import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Button, TextField, colors, spacing, typography } from "@edubell/ui";
import { useAuth } from "../../src/store/auth-context";

/// OTP Verification screen (spec §39, screen 3). Dual-OTP auth: two
/// independent codes must both verify — one sent via SMS to the phone
/// number, one via email. The API's error message is deliberately generic
/// ("Invalid or expired code.") for any failure reason, including which
/// code was wrong (spec §11) — this screen just surfaces it as-is.
export default function OtpVerifyScreen() {
  const { phoneNumber, email } = useLocalSearchParams<{ phoneNumber: string; email: string }>();
  const { verifyOtp, requestOtp } = useAuth();
  const [phoneCode, setPhoneCode] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);

  async function handleVerify() {
    setError(undefined);
    setLoading(true);
    try {
      await verifyOtp(phoneNumber, email, phoneCode, emailCode);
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
      await requestOtp(phoneNumber, email);
      setResent(true);
    } catch {
      setError("Couldn't resend the codes. Please try again.");
    } finally {
      setResending(false);
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Verify it's you</Text>
      <Text style={styles.subheading}>
        Enter the code sent to {phoneNumber} and the code sent to {email}
      </Text>

      <TextField
        label="Code sent by SMS"
        placeholder="123456"
        keyboardType="number-pad"
        maxLength={8}
        value={phoneCode}
        onChangeText={setPhoneCode}
      />
      <TextField
        label="Code sent by email"
        placeholder="654321"
        keyboardType="number-pad"
        maxLength={8}
        value={emailCode}
        onChangeText={setEmailCode}
        error={error}
      />

      <Button label="Verify" onPress={handleVerify} loading={loading} disabled={phoneCode.length < 4 || emailCode.length < 4} />
      <View style={styles.resendRow}>
        <Button label={resent ? "Codes resent" : "Resend codes"} onPress={handleResend} variant="ghost" loading={resending} />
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
