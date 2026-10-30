import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, Keyboard, StyleSheet, Text, type TextInputInstance, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Button, TextField, colors, spacing, typography } from "@edubell/ui";
import type { Account } from "@edubell/shared-types";
import { apiClient } from "../../../src/api/client";
import { SetupStepHeader } from "../../../src/components/SetupStepHeader";
import { useSetupStatus } from "../../../src/store/setup-status";
import { describeApiError } from "../../../src/utils/api-error";

/// Mandatory setup, step 1 of 2 — collects the parent's display name (the
/// field that's actually blank; email is already required non-null at
/// signup, so it's shown editable here but isn't what gates this step).
/// No ScreenHeader: no back, no menu, no way out — a focus-scoped
/// hardwareBackPress listener swallows Android's back button too.
export default function SetupProfileScreen() {
  const setupStatus = useSetupStatus();
  const [loading, setLoading] = useState(true);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const emailRef = useRef<TextInputInstance>(null);

  useEffect(() => {
    apiClient
      .get<Account>("/parents/me")
      .then((profile) => {
        setDisplayName(profile.displayName ?? "");
        setEmail(profile.email ?? "");
      })
      .finally(() => setLoading(false));
  }, []);

  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => true);
      return () => subscription.remove();
    }, []),
  );

  async function handleSubmit() {
    if (!displayName.trim()) {
      setError("Your name is required.");
      return;
    }
    setError(undefined);
    setSaving(true);
    try {
      await apiClient.patch("/parents/me", {
        displayName: displayName.trim(),
        email: email.trim() || undefined,
      });
    } catch (err) {
      setError(describeApiError(err, "Couldn't save your details. Please try again."));
      setSaving(false);
      return;
    }
    // The save itself succeeded — a hiccup in this best-effort refresh
    // shouldn't be reported as "couldn't save" (it wasn't). Both /setup
    // routes count as "already on a setup route" for (app)/_layout.tsx's
    // gate either way, so a stale setup.state here can't bounce back to
    // this screen.
    try {
      await setupStatus.refresh();
    } catch {
      // ignored — see comment above
    }
    setSaving(false);
    router.replace("/(app)/setup/child");
  }

  if (loading) {
    return (
      <View style={styles.screen}>
        <SetupStepHeader title="Set Up Your Profile" />
        <View style={styles.centered}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <SetupStepHeader title="Set Up Your Profile" />
      <View style={styles.container}>
        <Text style={styles.intro}>Tell us your name so EduBell knows who's using it.</Text>
        <TextField
          label="Your name"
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

        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button label="Continue" onPress={handleSubmit} loading={saving} />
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
  intro: {
    ...typography.body,
    color: colors.textMuted,
    marginBottom: spacing.lg,
  },
  error: {
    ...typography.caption,
    color: colors.danger,
    marginBottom: spacing.sm,
  },
});
