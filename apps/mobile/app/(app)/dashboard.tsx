import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, shadow, spacing, typography } from "@edubell/ui";
import type { AcademicEvent } from "@edubell/shared-types";
import { apiClient } from "../../src/api/client";
import { EventCard } from "../../src/components/EventCard";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { upcomingFirst } from "../../src/utils/event-sort";

const UPCOMING_LIMIT = 5;

/// Home/Dashboard (spec §39, screen 4) — the app's landing screen after
/// login. Surfaces the soonest few events across every child plus one-tap
/// entry points into the flows a parent uses most (add event, upload a
/// document). Every other destination (Calendar, All Events, Children,
/// Settings, …) now lives in the side menu (AppDrawer) rather than a button
/// row here.
export default function DashboardScreen() {
  const [events, setEvents] = useState<AcademicEvent[]>([]);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      apiClient
        .get<AcademicEvent[]>("/events")
        .then((all) => setEvents(upcomingFirst(all).slice(0, UPCOMING_LIMIT)))
        .finally(() => setLoading(false));
    }, []),
  );

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Home" mode="menu" />
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.greeting}>Welcome back 👋</Text>
        <Text style={styles.subGreeting}>Here's what's coming up for your children.</Text>

        <View style={styles.quickActions}>
          <QuickAction icon="add-circle" label="Add Event" onPress={() => router.push("/(app)/events/add")} />
          <QuickAction icon="cloud-upload" label="Upload Document" onPress={() => router.push("/(app)/documents/upload")} />
        </View>

        <Text style={styles.sectionTitle}>Upcoming</Text>
        {loading ? (
          <ActivityIndicator color={colors.primary} style={styles.spinner} />
        ) : events.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="calendar-clear-outline" size={32} color={colors.textMuted} />
            <Text style={styles.emptyText}>Nothing coming up yet.</Text>
          </View>
        ) : (
          events.map((event) => (
            <EventCard key={event.id} event={event} onPress={() => router.push(`/(app)/events/${event.id}`)} />
          ))
        )}
      </ScrollView>
    </View>
  );
}

function QuickAction({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable style={({ pressed }) => [styles.quickAction, pressed && styles.quickActionPressed]} onPress={onPress}>
      <View style={styles.quickActionIcon}>
        <Ionicons name={icon} size={22} color={colors.primary} />
      </View>
      <Text style={styles.quickActionLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  greeting: {
    ...typography.title,
    color: colors.text,
  },
  subGreeting: {
    ...typography.body,
    color: colors.textMuted,
    marginTop: spacing.xxs,
    marginBottom: spacing.lg,
  },
  quickActions: {
    flexDirection: "row",
    gap: spacing.sm,
    marginBottom: spacing.xl,
  },
  quickAction: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    alignItems: "flex-start",
    ...shadow.card,
  },
  quickActionPressed: {
    opacity: 0.85,
  },
  quickActionIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.sm,
  },
  quickActionLabel: {
    ...typography.bodyBold,
    color: colors.text,
  },
  sectionTitle: {
    ...typography.heading,
    color: colors.text,
    marginBottom: spacing.sm,
  },
  spinner: {
    marginTop: spacing.lg,
  },
  empty: {
    alignItems: "center",
    paddingVertical: spacing.xl,
    gap: spacing.sm,
  },
  emptyText: {
    ...typography.body,
    color: colors.textMuted,
  },
});
