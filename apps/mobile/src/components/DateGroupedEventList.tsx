import { useEffect, useRef } from "react";
import { SectionList, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, typography } from "@edubell/ui";
import type { AcademicEvent } from "@edubell/shared-types";
import { EventCard } from "./EventCard";
import { groupEventsByDate, type EventDateSection } from "../utils/event-grouping";

export interface DateGroupedEventListProps {
  events: AcademicEvent[];
  emptyIcon: keyof typeof Ionicons.glyphMap;
  emptyText: string;
  /// List View wants the agenda auto-scrolled to the most recently *added*
  /// event (not the chronologically-latest one) on load, per the user's
  /// explicit instruction not to sort newest-first but to still land there.
  /// History has no such requirement and omits this.
  scrollToNewest?: boolean;
  ListHeaderComponent?: React.ReactElement | null;
  /// The tab route this list is rendered in (e.g. "/(app)/(tabs)/list") —
  /// passed through to Event Details as `from` so its back button can
  /// return here directly via router.replace() instead of router.back(),
  /// which isn't reliable across the (tabs) navigator boundary (reported:
  /// "no way to get back to original view").
  fromPath: string;
}

/// Shared date-grouped agenda renderer — originally the Calendar screen's
/// SectionList, extracted so List View and History both render events
/// identically (spec: "History... default event list view format").
export function DateGroupedEventList({
  events,
  emptyIcon,
  emptyText,
  scrollToNewest = false,
  ListHeaderComponent,
  fromPath,
}: DateGroupedEventListProps) {
  const listRef = useRef<SectionList<AcademicEvent, EventDateSection>>(null);
  const sections = groupEventsByDate(events);

  useEffect(() => {
    if (!scrollToNewest || sections.length === 0) return;
    const newest = [...events].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )[0];
    if (!newest) return;
    const sectionIndex = sections.findIndex((section) => section.data.some((event) => event.id === newest.id));
    if (sectionIndex === -1) return;
    const itemIndex = sections[sectionIndex].data.findIndex((event) => event.id === newest.id);

    // Layout needs a tick to settle before scrollToLocation has anything to
    // measure; onScrollToIndexFailed covers the (rare, variable-row-height)
    // case where the estimate is still off.
    const timer = setTimeout(() => {
      listRef.current?.scrollToLocation({ sectionIndex, itemIndex, animated: true, viewPosition: 0.3 });
    }, 150);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events.length, scrollToNewest]);

  return (
    <SectionList
      ref={listRef}
      contentContainerStyle={styles.list}
      sections={sections}
      keyExtractor={(item) => item.id}
      ListHeaderComponent={ListHeaderComponent}
      onScrollToIndexFailed={() => {
        /* estimate was off for a variable-height row — safe to ignore, the
           list is still fully scrollable by hand */
      }}
      renderSectionHeader={({ section }) => <DateHeader isoDate={section.title} />}
      ListEmptyComponent={
        <View style={styles.empty}>
          <Ionicons name={emptyIcon} size={32} color={colors.textMuted} />
          <Text style={styles.emptyText}>{emptyText}</Text>
        </View>
      }
      renderItem={({ item }) => (
        <EventCard
          event={item}
          onPress={() => router.push({ pathname: `/(app)/events/${item.id}`, params: { from: fromPath } })}
        />
      )}
    />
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

const styles = StyleSheet.create({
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
