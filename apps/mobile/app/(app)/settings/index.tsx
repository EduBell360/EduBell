import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Button, colors, spacing, typography } from "@edubell/ui";
import type { Account } from "@edubell/shared-types";
import { apiClient } from "../../../src/api/client";
import { useAuth } from "../../../src/store/auth-context";

/// Settings/Profile (spec §39, screen 16). Reads GET /api/v1/parents/me
/// (Part 6) and is the one place a parent can log out (Part 11) — every
/// other screen assumes an authenticated session and has no reason to
/// surface this.
export default function SettingsScreen() {
  const { logout } = useAuth();
  const [profile, setProfile] = useState<Account | null>(null);
  const [loading, setLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    apiClient
      .get<Account>("/parents/me")
      .then(setProfile)
      .finally(() => setLoading(false));
  }, []);

  async function handleLogout() {
    setLoggingOut(true);
    await logout();
    router.replace("/(auth)/login");
  }

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Your profile</Text>
      {loading ? (
        <ActivityIndicator color={colors.primary} />
      ) : profile ? (
        <View style={styles.card}>
          <Text style={styles.label}>Mobile number</Text>
          <Text style={styles.value}>{profile.phoneNumber}</Text>
          <Text style={[styles.label, styles.labelSpaced]}>Name</Text>
          <Text style={styles.value}>{profile.displayName ?? "Not set"}</Text>
        </View>
      ) : (
        <Text style={styles.value}>Couldn't load your profile.</Text>
      )}

      <View style={styles.logoutRow}>
        <Button label="Log out" onPress={handleLogout} variant="secondary" loading={loggingOut} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    padding: spacing.lg,
  },
  heading: {
    ...typography.title,
    color: colors.text,
    marginBottom: spacing.md,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    padding: spacing.md,
  },
  label: {
    ...typography.caption,
    color: colors.textMuted,
  },
  labelSpaced: {
    marginTop: spacing.sm,
  },
  value: {
    ...typography.body,
    color: colors.text,
  },
  logoutRow: {
    marginTop: spacing.xl,
  },
});
