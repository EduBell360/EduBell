import { useCallback, useState } from "react";
import { ActivityIndicator, SectionList, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, typography } from "@edubell/ui";
import type { AcademicEvent } from "@edubell/shared-types";
import { apiClient } from "../../src/api/client";
import { EventCard } from "../../src/components/EventCard";
import { ScreenHeader } from "../../src/components/ScreenHeader";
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

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Calendar" mode="menu" />
      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <SectionList
          contentContainerStyle={styles.list}
          sections={sections}
          keyExtractor={(item) => item.id}
          renderSectionHeader={({ section }) => <DateHeader isoDate={section.title} />}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="calendar-outline" size={32} color={colors.textMuted} />
              <Text style={styles.emptyText}>No dated events yet.</Text>
            </View>
          }
          renderItem={({ item }) => <EventCard event={item} onPress={() => router.push(`/(app)/events/${item.id}`)} />}
        />
      )}
    </View>
  );
}

function DateHeader({ isoDate }: { isoDate: string }) {
  const date = new Date(`${isoDate}T00:00:00`);
  const weekday = date.toLocaleDateString("en-IN", { weekday: "short" });
  const day = date.getDate();
  const month = date.toLocaleDateString("en-IN", { month: "short" });
  return (
    <View style={styles.dateHeader}>
      <View style={styles.dateBadge}>
        <Text style={styles.dateBadgeDay}>{day}</Text>
      </View>
      <View>
        <Text style={styles.dateBadgeWeekday}>{weekday}</Text>
        <Text style={styles.dateBadgeMonth}>{month}</Text>
      </View>
    </View>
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
    paddingBottom: spacing.xxl,
  },
  dateHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  dateBadge: {
    width: 36,
    height: 36,
    borderRadius: radius.sm + 2,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  dateBadgeDay: {
    ...typography.bodyBold,
    color: colors.primaryText,
  },
  dateBadgeWeekday: {
    ...typography.caption,
    color: colors.text,
    fontWeight: "700",
  },
  dateBadgeMonth: {
    ...typography.caption,
    color: colors.textMuted,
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
