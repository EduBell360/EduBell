import { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Button, colors, spacing, typography } from "@edubell/ui";
import type { AcademicEvent } from "@edubell/shared-types";
import { apiClient } from "../../../src/api/client";
import { eventTypeLabel } from "../../../src/utils/event-type-labels";
import { formatForDisplay } from "../../../src/utils/datetime";

/// Event List (spec §39, screen 6) — every academic event across every
/// child, newest-created first (matches GET /events' server-side ordering).
export default function EventsListScreen() {
  const [events, setEvents] = useState<AcademicEvent[]>([]);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      apiClient
        .get<AcademicEvent[]>("/events")
        .then(setEvents)
        .finally(() => setLoading(false));
    }, []),
  );

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={events}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={<Text style={styles.empty}>No events yet.</Text>}
        renderItem={({ item }) => (
          <Pressable style={styles.card} onPress={() => router.push(`/(app)/events/${item.id}`)}>
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.meta}>
              {eventTypeLabel(item.eventType)}
              {item.startDateTime ? ` · ${formatForDisplay(item.startDateTime)}` : ""}
            </Text>
          </Pressable>
        )}
      />
      <View style={styles.addButtonRow}>
        <Button label="+ Add Academic Event" onPress={() => router.push("/(app)/events/add")} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.background,
  },
  list: {
    padding: spacing.lg,
    gap: spacing.sm,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    padding: spacing.md,
  },
  title: {
    ...typography.heading,
    color: colors.text,
  },
  meta: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: spacing.xs,
  },
  empty: {
    ...typography.body,
    color: colors.textMuted,
    textAlign: "center",
    marginTop: spacing.xl,
  },
  addButtonRow: {
    padding: spacing.lg,
  },
});
