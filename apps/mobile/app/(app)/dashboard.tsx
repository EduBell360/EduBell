import { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Button, colors, spacing, typography } from "@edubell/ui";
import type { AcademicEvent } from "@edubell/shared-types";
import { apiClient } from "../../src/api/client";
import { eventTypeLabel } from "../../src/utils/event-type-labels";
import { formatForDisplay } from "../../src/utils/datetime";
import { upcomingFirst } from "../../src/utils/event-sort";

const UPCOMING_LIMIT = 5;

/// Home/Dashboard (spec §39, screen 4) — the app's landing screen after
/// login. Surfaces the soonest few events across every child plus one-tap
/// entry points into the flows a parent uses most (add event, upload a
/// document, manage children).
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
    <View style={styles.container}>
      <View style={styles.quickActions}>
        <Button label="+ Add Event" onPress={() => router.push("/(app)/events/add")} />
        <Button label="Upload Document" variant="secondary" onPress={() => router.push("/(app)/documents/upload")} />
      </View>

      <Text style={styles.sectionTitle}>Upcoming</Text>
      {loading ? (
        <ActivityIndicator color={colors.primary} />
      ) : (
        <FlatList
          data={events}
          keyExtractor={(item) => item.id}
          ListEmptyComponent={<Text style={styles.empty}>Nothing coming up.</Text>}
          renderItem={({ item }) => (
            <Pressable style={styles.card} onPress={() => router.push(`/(app)/events/${item.id}`)}>
              <Text style={styles.title}>{item.title}</Text>
              <Text style={styles.meta}>
                {eventTypeLabel(item.eventType)}
                {item.startDateTime ? ` · ${formatForDisplay(item.startDateTime)}` : ""}
                {!item.startDateTime && item.deadline ? ` · Due ${formatForDisplay(item.deadline)}` : ""}
              </Text>
            </Pressable>
          )}
        />
      )}

      <View style={styles.navRow}>
        <Button label="All Events" variant="secondary" onPress={() => router.push("/(app)/events")} />
        <Button label="Calendar" variant="secondary" onPress={() => router.push("/(app)/calendar")} />
        <Button label="Children" variant="secondary" onPress={() => router.push("/(app)/children")} />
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
  quickActions: {
    flexDirection: "row",
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  sectionTitle: {
    ...typography.heading,
    color: colors.text,
    marginBottom: spacing.sm,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  title: {
    ...typography.body,
    color: colors.text,
    fontWeight: "600",
  },
  meta: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: spacing.xs,
  },
  empty: {
    ...typography.body,
    color: colors.textMuted,
  },
  navRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginTop: spacing.md,
  },
});
