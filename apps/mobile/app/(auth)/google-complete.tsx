import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Button, TextField, colors, spacing, typography } from "@edubell/ui";
import { ApiError } from "@edubell/api-client";
import { apiClient } from "../../src/api/client";
import { useAuth } from "../../src/store/auth-context";
import { isValidIndianMobileNumber, toE164IndianPhoneNumber } from "../../src/utils/phone";

interface CompleteGoogleSignupResponse {
  accessToken: string;
  refreshToken: string;
}

/// Shown after a brand-new "Continue with Google" sign-in (GoogleSignInButton,
/// from either login.tsx or signup.tsx). Google/Auth0 already proved the
/// parent's email, but every Account still needs a name and a phone number
/// (Auth0's identity key, Decision D1) to finish signing up. `ticket` is a
/// short-lived, server-signed token from AuthService.loginWithGoogle
/// carrying the verified email — the server re-derives the email from it
/// rather than trusting whatever this screen might submit (see
/// CompleteGoogleSignupDto's doc comment); firstName/lastName have no such
/// proof requirement (same as the OTP signup path — see auth.service.ts's
/// combineDisplayName), so they're taken as typed here.
export default function GoogleCompleteScreen() {
  const { ticket, email } = useLocalSearchParams<{ ticket: string; email: string }>();
  const { signInWithTokens } = useAuth();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);

  async function handleSubmit() {
    if (!firstName.trim()) {
      setError("First name is required.");
      return;
    }
    if (!isValidIndianMobileNumber(phone)) {
      setError("Enter a valid 10-digit mobile number.");
      return;
    }
    setError(undefined);
    setLoading(true);
    try {
      const result = await apiClient.post<CompleteGoogleSignupResponse>("/auth/social/google/complete", {
        ticket,
        phoneNumber: toE164IndianPhoneNumber(phone),
        firstName: firstName.trim(),
        lastName: lastName.trim() || undefined,
      });
      await signInWithTokens(result.accessToken, result.refreshToken);
      router.replace("/(app)/(tabs)/list");
    } catch (err) {
      setError(err instanceof ApiError ? "Couldn't finish signing up. Please try again." : "Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Almost done</Text>
      <Text style={styles.subheading}>Signed in as {email}. Add a few more details to finish setting up EduBell.</Text>

      <TextField label="First name" placeholder="Priya" value={firstName} onChangeText={setFirstName} />
      <TextField label="Last name (optional)" placeholder="Sharma" value={lastName} onChangeText={setLastName} />
      <TextField
        label="Mobile number"
        placeholder="98765 43210"
        keyboardType="phone-pad"
        maxLength={10}
        value={phone}
        onChangeText={setPhone}
        error={error}
      />

      <Button label="Finish signing up" onPress={handleSubmit} loading={loading} disabled={phone.length < 10 || !firstName.trim()} />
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
});
