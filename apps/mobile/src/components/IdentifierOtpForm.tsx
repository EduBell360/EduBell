import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Button, TextField, colors, spacing } from "@edubell/ui";
import { ApiError } from "@edubell/api-client";
import { useAuth, type OtpIdentifiers } from "../store/auth-context";
import { isValidIndianMobileNumber, toE164IndianPhoneNumber } from "../utils/phone";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function looksLikeEmail(value: string): boolean {
  return value.includes("@");
}

export interface IdentifierOtpFormProps {
  /// Extra route params forwarded to otp-verify.tsx alongside whichever
  /// identifiers get collected. Unused by both current callers (login.tsx,
  /// signup.tsx) — name collection was moved off signup entirely and into
  /// the mandatory post-login setup/profile.tsx screen — but left available
  /// for a future caller that needs to carry something else through.
  extraVerifyParams?: Record<string, string>;
}

/// Shared by Login and Signup (spec §39, screens 2 & signup) — the smart,
/// single-identifier OTP request/verify flow is identical for both; only
/// the surrounding heading/copy/cross-link differs, which each screen
/// supplies itself. A parent types ONE thing — phone or email — and
/// requestOtp() resolves the other side automatically for a returning
/// account. A never-seen identifier reveals a second field asking for just
/// the missing one, rather than always demanding both up front.
export function IdentifierOtpForm({ extraVerifyParams }: IdentifierOtpFormProps) {
  const { requestOtp } = useAuth();
  const [identifier, setIdentifier] = useState("");
  const [secondIdentifier, setSecondIdentifier] = useState("");
  const [missing, setMissing] = useState<"phoneNumber" | "email" | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);

  const identifierIsEmail = looksLikeEmail(identifier);
  const identifierValid = identifierIsEmail ? EMAIL_PATTERN.test(identifier.trim()) : isValidIndianMobileNumber(identifier);

  function primaryIdentifiers(): OtpIdentifiers {
    return identifierIsEmail ? { email: identifier.trim() } : { phoneNumber: toE164IndianPhoneNumber(identifier) };
  }

  async function submit(identifiers: OtpIdentifiers) {
    setError(undefined);
    setLoading(true);
    try {
      const result = await requestOtp(identifiers);
      if (result.status === "NEEDS_SECOND_IDENTIFIER") {
        setMissing(result.missing ?? null);
        return;
      }
      const params: Record<string, string> = { ...extraVerifyParams };
      if (identifiers.phoneNumber) params.phoneNumber = identifiers.phoneNumber;
      if (identifiers.email) params.email = identifiers.email;
      router.push({ pathname: "/(auth)/otp-verify", params });
    } catch (err) {
      setError(err instanceof ApiError ? "Couldn't send the code. Please try again." : "Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function handleFirstSubmit() {
    if (!identifierValid) {
      setError(identifierIsEmail ? "Enter a valid email address." : "Enter a valid 10-digit mobile number.");
      return;
    }
    submit(primaryIdentifiers());
  }

  function handleSecondSubmit() {
    const secondValid = missing === "email" ? EMAIL_PATTERN.test(secondIdentifier.trim()) : isValidIndianMobileNumber(secondIdentifier);
    if (!secondValid) {
      setError(missing === "email" ? "Enter a valid email address." : "Enter a valid 10-digit mobile number.");
      return;
    }
    const second: OtpIdentifiers =
      missing === "email" ? { email: secondIdentifier.trim() } : { phoneNumber: toE164IndianPhoneNumber(secondIdentifier) };
    submit({ ...primaryIdentifiers(), ...second });
  }

  function handleChangeIdentifier() {
    setMissing(null);
    setSecondIdentifier("");
    setError(undefined);
  }

  return (
    <View>
      <TextField
        label="Phone number or email"
        placeholder="98765 43210 or priya@example.com"
        autoCapitalize="none"
        autoCorrect={false}
        value={identifier}
        onChangeText={(text) => {
          setIdentifier(text);
          if (missing) handleChangeIdentifier();
        }}
        error={!missing ? error : undefined}
        editable={!missing}
      />

      {missing ? (
        <TextField
          label={missing === "email" ? "Email address" : "Mobile number"}
          placeholder={missing === "email" ? "priya@example.com" : "98765 43210"}
          keyboardType={missing === "email" ? "email-address" : "phone-pad"}
          autoCapitalize="none"
          maxLength={missing === "phoneNumber" ? 10 : undefined}
          value={secondIdentifier}
          onChangeText={setSecondIdentifier}
          error={error}
        />
      ) : null}

      <Button
        label="Get OTP"
        onPress={missing ? handleSecondSubmit : handleFirstSubmit}
        loading={loading}
        disabled={missing ? secondIdentifier.length === 0 : identifier.length === 0}
      />

      {missing ? (
        <View style={styles.changeRow}>
          <Button label="Use a different phone or email" variant="ghost" onPress={handleChangeIdentifier} />
        </View>
      ) : null}
    </View>
  );
}

export function OrDivider() {
  return (
    <View style={styles.dividerRow}>
      <View style={styles.dividerLine} />
      <Text style={styles.dividerLabel}>or</Text>
      <View style={styles.dividerLine} />
    </View>
  );
}

const styles = StyleSheet.create({
  changeRow: {
    marginTop: spacing.sm,
    alignItems: "center",
  },
  dividerRow: {
    flexDirection: "row",
    alignItems: "center",
    marginVertical: spacing.lg,
  },
  dividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
  dividerLabel: {
    color: colors.textMuted,
    marginHorizontal: spacing.sm,
    fontSize: 12,
  },
});
