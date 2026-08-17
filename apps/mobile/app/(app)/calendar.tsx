import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, SectionList, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { colors, spacing, typography } from "@edubell/ui";
import type { AcademicEvent } from "@edubell/shared-types";
import { apiClient } from "../../src/api/client";
import { eventTypeLabel } from "../../src/utils/event-type-labels";
import { relevantDate } from "../../src/utils/event-sort";

interface Section {
  title: string;
  data: AcademicEvent[];
}

/// Calendar (spec §39, screen 5) — a date-grouped agenda rather than a
/// month-grid widget (no calendar-grid dependency in this MVP; a real
/// month view is a natural follow-up once a native calendar component is
/// pulled in). Events with no date are omitted here — they still show up
/// in the full Events list.
export default function CalendarScreen() {
  const [sections, setSections] = useState<Section[]>([]);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      apiClient
        .get<AcademicEvent[]>("/events")
        .then((events) => setSections(groupByDate(events)))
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
    <SectionList
      style={styles.container}
      contentContainerStyle={styles.list}
      sections={sections}
      keyExtractor={(item) => item.id}
      renderSectionHeader={({ section }) => <Text style={styles.sectionHeader}>{section.title}</Text>}
      ListEmptyComponent={<Text style={styles.empty}>No dated events yet.</Text>}
      renderItem={({ item }) => (
        <Pressable style={styles.card} onPress={() => router.push(`/(app)/events/${item.id}`)}>
          <Text style={styles.title}>{item.title}</Text>
          <Text style={styles.meta}>{eventTypeLabel(item.eventType)}</Text>
        </Pressable>
      )}
    />
  );
}

function groupByDate(events: AcademicEvent[]): Section[] {
  const groups = new Map<string, AcademicEvent[]>();
  for (const event of events) {
    const date = relevantDate(event);
    if (!date) continue;
    const key = date.toISOString().slice(0, 10);
    const existing = groups.get(key) ?? [];
    existing.push(event);
    groups.set(key, existing);
  }
  return Array.from(groups.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([title, data]) => ({ title, data }));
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
  },
  sectionHeader: {
    ...typography.heading,
    color: colors.text,
    marginTop: spacing.md,
    marginBottom: spacing.xs,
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
    textAlign: "center",
    marginTop: spacing.xl,
  },
});
