import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Keyboard, StyleSheet, Text, type TextInputInstance, View } from "react-native";
import { router } from "expo-router";
import { Button, TextField, colors, spacing, typography } from "@edubell/ui";
import { ApiError } from "@edubell/api-client";
import type { Account } from "@edubell/shared-types";
import { apiClient } from "../../../src/api/client";
import { ScreenHeader } from "../../../src/components/ScreenHeader";

/// Edit Profile — previously there was no way to change a parent's own
/// display name/email at all, only view them (Profile & Child Management
/// just rendered GET /parents/me read-only). Phone number is deliberately
/// not editable here: it's the sole login identity (phone+OTP), not just a
/// profile field, so changing it is a different, unbuilt flow, not a typo
/// this screen should let someone accidentally introduce.
export default function EditProfileScreen() {
  const [loading, setLoading] = useState(true);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const emailRef = useRef<TextInputInstance>(null);

  useEffect(() => {
    apiClient
      .get<Account>("/parents/me")
      .then((profile) => {
        setDisplayName(profile.displayName ?? "");
        setEmail(profile.email ?? "");
        setPhoneNumber(profile.phoneNumber);
      })
      .finally(() => setLoading(false));
  }, []);

  async function handleSubmit() {
    setError(undefined);
    setSaving(true);
    try {
      await apiClient.patch("/parents/me", {
        displayName: displayName.trim() || undefined,
        email: email.trim() || undefined,
      });
      router.back();
    } catch (err) {
      if (err instanceof ApiError && Array.isArray((err.body as { message?: unknown })?.message)) {
        setError(((err.body as { message: string[] }).message)[0]);
      } else {
        setError("Couldn't save these changes. Please try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Edit Profile" mode="back" />
        <View style={styles.centered}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Edit Profile" mode="back" />
      <View style={styles.container}>
        <TextField
          label="Display name"
          value={displayName}
          onChangeText={setDisplayName}
          placeholder="Priya Sharma"
          returnKeyType="next"
          onSubmitEditing={() => emailRef.current?.focus()}
          blurOnSubmit={false}
        />
        <TextField
          ref={emailRef}
          label="Email (optional)"
          value={email}
          onChangeText={setEmail}
          placeholder="priya@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          returnKeyType="done"
          onSubmitEditing={() => Keyboard.dismiss()}
        />
        <View style={styles.phoneField}>
          <Text style={styles.phoneLabel}>Phone number</Text>
          <Text style={styles.phoneValue}>{phoneNumber}</Text>
          <Text style={styles.phoneNote}>Your phone number is your sign-in method and can't be changed here.</Text>
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button label="Save Changes" onPress={handleSubmit} loading={saving} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  container: {
    flex: 1,
    padding: spacing.lg,
  },
  phoneField: {
    marginBottom: spacing.lg,
  },
  phoneLabel: {
    ...typography.overline,
    color: colors.textMuted,
    marginBottom: spacing.xs,
    textTransform: "uppercase",
  },
  phoneValue: {
    ...typography.body,
    color: colors.textMuted,
  },
  phoneNote: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: spacing.xs,
  },
  error: {
    ...typography.caption,
    color: colors.danger,
    marginBottom: spacing.sm,
  },
});
