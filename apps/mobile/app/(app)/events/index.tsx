import { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, shadow, spacing, typography } from "@edubell/ui";
import type { AcademicEvent } from "@edubell/shared-types";
import { apiClient } from "../../../src/api/client";
import { EventCard } from "../../../src/components/EventCard";
import { ScreenHeader } from "../../../src/components/ScreenHeader";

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

  return (
    <View style={styles.screen}>
      <ScreenHeader title="All Events" mode="menu" />
      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={events}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="list-outline" size={32} color={colors.textMuted} />
              <Text style={styles.emptyText}>No events yet.</Text>
            </View>
          }
          renderItem={({ item }) => <EventCard event={item} onPress={() => router.push(`/(app)/events/${item.id}`)} />}
        />
      )}
      <Pressable
        style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}
        accessibilityRole="button"
        accessibilityLabel="Add Academic Event"
        onPress={() => router.push("/(app)/events/add")}
      >
        <Ionicons name="add" size={28} color={colors.primaryText} />
      </Pressable>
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
  list: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl + 56,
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
  fab: {
    position: "absolute",
    right: spacing.lg,
    bottom: spacing.lg,
    width: 56,
    height: 56,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    ...shadow.raised,
  },
  fabPressed: {
    opacity: 0.9,
  },
});
