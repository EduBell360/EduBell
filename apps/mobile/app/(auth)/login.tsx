import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Button, TextField, colors, radius, spacing, typography } from "@edubell/ui";
import { ApiError } from "@edubell/api-client";
import { useAuth } from "../../src/store/auth-context";
import { isValidIndianMobileNumber, toE164IndianPhoneNumber } from "../../src/utils/phone";

/// Login screen (spec §39, screen 2). Collects a bare 10-digit Indian
/// mobile number, converts it to E.164 (see src/utils/phone.ts), and
/// triggers POST /api/v1/auth/otp/request before handing off to the OTP
/// verification screen — no session exists yet at this point.
export default function LoginScreen() {
  const { requestOtp } = useAuth();
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);

  async function handleSubmit() {
    if (!isValidIndianMobileNumber(phone)) {
      setError("Enter a valid 10-digit mobile number.");
      return;
    }
    setError(undefined);
    setLoading(true);
    const phoneNumber = toE164IndianPhoneNumber(phone);
    try {
      await requestOtp(phoneNumber);
      router.push({ pathname: "/(auth)/otp-verify", params: { phoneNumber } });
    } catch (err) {
      setError(err instanceof ApiError ? "Couldn't send the code. Please try again." : "Network error. Please try again.");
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
      <Text style={styles.subheading}>Enter your mobile number to get started</Text>

      <TextField
        label="Mobile number"
        placeholder="98765 43210"
        keyboardType="phone-pad"
        maxLength={10}
        value={phone}
        onChangeText={setPhone}
        error={error}
      />

      <Button label="Send OTP" onPress={handleSubmit} loading={loading} disabled={phone.length < 10} />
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
