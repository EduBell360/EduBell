import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Button, TextField, colors, radius, spacing, typography } from "@edubell/ui";
import { ApiError } from "@edubell/api-client";
import { useAuth } from "../../src/store/auth-context";
import { isValidIndianMobileNumber, toE164IndianPhoneNumber } from "../../src/utils/phone";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/// Login screen (spec §39, screen 2). Dual-OTP auth: collects both a bare
/// 10-digit Indian mobile number (converted to E.164, see
/// src/utils/phone.ts) and an email address, and triggers POST
/// /api/v1/auth/otp/request — which sends one code via SMS and a second via
/// email. Both must verify (otp-verify.tsx) before a session exists.
export default function LoginScreen() {
  const { requestOtp } = useAuth();
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);

  const emailValid = EMAIL_PATTERN.test(email.trim());

  async function handleSubmit() {
    if (!isValidIndianMobileNumber(phone)) {
      setError("Enter a valid 10-digit mobile number.");
      return;
    }
    if (!emailValid) {
      setError("Enter a valid email address.");
      return;
    }
    setError(undefined);
    setLoading(true);
    const phoneNumber = toE164IndianPhoneNumber(phone);
    const trimmedEmail = email.trim();
    try {
      await requestOtp(phoneNumber, trimmedEmail);
      router.push({ pathname: "/(auth)/otp-verify", params: { phoneNumber, email: trimmedEmail } });
    } catch (err) {
      setError(err instanceof ApiError ? "Couldn't send the codes. Please try again." : "Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.brandMark}>
        <Ionicons name="school" size={30} color={colors.primaryText} />
      </View>
      <Text style={styles.heading}>Welcome to EduBell</Text>
      <Text style={styles.subheading}>Enter your mobile number and email to get started</Text>

      <TextField
        label="Mobile number"
        placeholder="98765 43210"
        keyboardType="phone-pad"
        maxLength={10}
        value={phone}
        onChangeText={setPhone}
      />
      <TextField
        label="Email address"
        placeholder="priya@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        value={email}
        onChangeText={setEmail}
        error={error}
      />

      <Button label="Send codes" onPress={handleSubmit} loading={loading} disabled={phone.length < 10 || !emailValid} />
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
});
