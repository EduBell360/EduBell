import { useCallback, useState } from "react";
import { ActivityIndicator, StyleSheet, Switch, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { Card, colors, spacing, typography } from "@edubell/ui";
import type { NotificationPreferences } from "@edubell/shared-types";
import { apiClient } from "../../../src/api/client";
import { ScreenHeader } from "../../../src/components/ScreenHeader";

/// Notification Preferences (spec §39, §43, screen 14) — deliberately just
/// two toggles for the MVP UI (spec: "even though the MVP UI stays simple")
/// even though the backend's NotificationPreference table supports
/// per-category granularity. No native picker/switch dependency needed —
/// React Native's own Switch is a built-in, no extra install.
export default function NotificationPreferencesScreen() {
  const [preferences, setPreferences] = useState<NotificationPreferences | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<keyof NotificationPreferences | null>(null);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      apiClient
        .get<NotificationPreferences>("/preferences")
        .then(setPreferences)
        .finally(() => setLoading(false));
    }, []),
  );

  async function toggle(key: keyof NotificationPreferences, value: boolean) {
    setPreferences((prev) => (prev ? { ...prev, [key]: value } : prev)); // optimistic
    setSavingKey(key);
    try {
      const updated = await apiClient.patch<NotificationPreferences>("/preferences", { [key]: value });
      setPreferences(updated);
    } catch {
      setPreferences((prev) => (prev ? { ...prev, [key]: !value } : prev)); // revert on failure
    } finally {
      setSavingKey(null);
    }
  }

  if (loading || !preferences) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Notifications" mode="menu" />
        <View style={styles.centered}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Notifications" mode="menu" />
      <View style={styles.container}>
        <Card style={styles.row}>
          <View style={styles.rowText}>
            <Text style={styles.rowTitle}>Push reminders</Text>
            <Text style={styles.rowNote}>Get a reminder before an event's date or deadline.</Text>
          </View>
          <Switch
            value={preferences.pushEnabled}
            onValueChange={(value) => toggle("pushEnabled", value)}
            disabled={savingKey === "pushEnabled"}
            trackColor={{ true: colors.primary }}
          />
        </Card>

        <Card style={styles.row}>
          <View style={styles.rowText}>
            <Text style={styles.rowTitle}>WhatsApp weekly summary</Text>
            <Text style={styles.rowNote}>Get a summary of next week's events, once a week.</Text>
          </View>
          <Switch
            value={preferences.whatsappWeeklySummaryOptIn}
            onValueChange={(value) => toggle("whatsappWeeklySummaryOptIn", value)}
            disabled={savingKey === "whatsappWeeklySummaryOptIn"}
            trackColor={{ true: colors.primary }}
          />
        </Card>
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
    padding: spacing.lg,
    gap: spacing.sm,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  rowText: {
    flex: 1,
    marginRight: spacing.sm,
  },
  rowTitle: {
    ...typography.bodyBold,
    color: colors.text,
  },
  rowNote: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 2,
  },
});
