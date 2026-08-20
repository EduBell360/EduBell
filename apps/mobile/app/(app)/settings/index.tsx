import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Avatar, Button, Card, colors, spacing, typography } from "@edubell/ui";
import type { Account } from "@edubell/shared-types";
import { apiClient } from "../../../src/api/client";
import { ScreenHeader } from "../../../src/components/ScreenHeader";
import { useAuth } from "../../../src/store/auth-context";

/// Settings/Profile (spec §39, screen 16). Reads GET /api/v1/parents/me
/// (Part 6) and is the one place a parent can log out (Part 11) or delete
/// their account (Part 28, spec §47 "account/data deletion architecture")
/// — every other screen assumes an authenticated session and has no reason
/// to surface either.
export default function SettingsScreen() {
  const { logout } = useAuth();
  const [profile, setProfile] = useState<Account | null>(null);
  const [loading, setLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const [deleting, setDeleting] = useState(false);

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

  function handleDeleteAccount() {
    Alert.alert(
      "Delete your account?",
      "This permanently removes your account, children, and documents from EduBell. This can't be undone.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete account", style: "destructive", onPress: confirmDeleteAccount },
      ],
    );
  }

  async function confirmDeleteAccount() {
    setDeleting(true);
    try {
      await apiClient.delete("/parents/me");
      await logout();
      router.replace("/(auth)/login");
    } catch {
      setDeleting(false);
      Alert.alert("Couldn't delete your account", "Please try again.");
    }
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Settings" mode="menu" />
      <View style={styles.container}>
        {loading ? (
          <ActivityIndicator color={colors.primary} />
        ) : profile ? (
          <Card style={styles.card}>
            <Avatar name={profile.displayName ?? profile.phoneNumber} size={56} />
            <View style={styles.profileInfo}>
              <Text style={styles.name}>{profile.displayName ?? "Parent"}</Text>
              <Text style={styles.phone}>{profile.phoneNumber}</Text>
            </View>
          </Card>
        ) : (
          <Text style={styles.value}>Couldn't load your profile.</Text>
        )}

        <View style={styles.logoutRow}>
          <Button label="Log out" onPress={handleLogout} variant="danger" loading={loggingOut} />
        </View>

        <View style={styles.deleteRow}>
          <Button label="Delete account" onPress={handleDeleteAccount} variant="ghost" loading={deleting} disabled={loading} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    flex: 1,
    padding: spacing.lg,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  profileInfo: {
    flex: 1,
  },
  name: {
    ...typography.heading,
    color: colors.text,
  },
  phone: {
    ...typography.body,
    color: colors.textMuted,
    marginTop: 2,
  },
  value: {
    ...typography.body,
    color: colors.text,
  },
  logoutRow: {
    marginTop: spacing.xl,
  },
  deleteRow: {
    marginTop: spacing.md,
  },
});
