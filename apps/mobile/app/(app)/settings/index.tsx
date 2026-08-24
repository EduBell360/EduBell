import { useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Button, colors, spacing, typography } from "@edubell/ui";
import { apiClient } from "../../../src/api/client";
import { ScreenHeader } from "../../../src/components/ScreenHeader";
import { useAuth } from "../../../src/store/auth-context";

/// Settings (spec §39, screen 16; trimmed per the navigation redesign) —
/// now holds only account deletion (Part 28, spec §47 "account/data
/// deletion architecture"). Profile display moved to the new Profile &
/// Child Management screen; Logout stays exclusively in the drawer, per the
/// user's explicit instruction not to duplicate it here.
export default function SettingsScreen() {
  const { logout } = useAuth();
  const [deleting, setDeleting] = useState(false);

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
        <Text style={styles.sectionTitle}>Account</Text>
        <Button label="Delete account" onPress={handleDeleteAccount} variant="ghost" loading={deleting} />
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
  sectionTitle: {
    ...typography.heading,
    color: colors.text,
    marginBottom: spacing.md,
  },
});
