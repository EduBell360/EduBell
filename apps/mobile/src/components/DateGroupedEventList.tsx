import { useEffect, useMemo, useRef } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, typography } from "@edubell/ui";
import type { AcademicEvent } from "@edubell/shared-types";
import { eventTypeMeta } from "../utils/event-type-meta";
import { groupEventsByDate } from "../utils/event-grouping";
import { formatMonthYear } from "../utils/month";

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

interface TimelineRowData {
  event: AcademicEvent;
  isoDate: string;
  /// Only the first event of a date shows that date's label — the vertical
  /// spine line runs continuously through every row regardless.
  showDate: boolean;
  /// True for the first row of a new month (spec: "just before the very
  /// first event of a month, mention a line with month name") — renders a
  /// full-width month header above this row, breaking the spine there.
  showMonth: boolean;
}

/// Shared timeline agenda renderer — List View and History both render
/// events identically (spec: "History... default event list view format").
/// A continuous vertical line runs down the left with each date's events
/// branching off to the right (per explicit instruction), replacing the
/// earlier per-date-section-header layout. Flattened to one row per event
/// (rather than SectionList's date-then-events nesting) so the spine line
/// can span every row edge-to-edge with no gaps between sections.
export function DateGroupedEventList({
  events,
  emptyIcon,
  emptyText,
  scrollToNewest = false,
  ListHeaderComponent,
  fromPath,
}: DateGroupedEventListProps) {
  const listRef = useRef<FlatList<TimelineRowData>>(null);

  const rows = useMemo(() => {
    const sections = groupEventsByDate(events);
    const flat: TimelineRowData[] = [];
    let lastMonthKey: string | null = null;
    for (const section of sections) {
      const monthKey = section.title.slice(0, 7); // "YYYY-MM"
      const showMonth = monthKey !== lastMonthKey;
      lastMonthKey = monthKey;
      section.data.forEach((event, index) => {
        flat.push({ event, isoDate: section.title, showDate: index === 0, showMonth: showMonth && index === 0 });
      });
    }
    return flat;
  }, [events]);

  useEffect(() => {
    if (!scrollToNewest || rows.length === 0) return;
    const newest = [...events].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )[0];
    if (!newest) return;
    const index = rows.findIndex((row) => row.event.id === newest.id);
    if (index === -1) return;

    // Layout needs a tick to settle before scrollToIndex has anything to
    // measure; onScrollToIndexFailed covers the (rare, variable-row-height)
    // case where the estimate is still off.
    const timer = setTimeout(() => {
      listRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.3 });
    }, 150);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events.length, scrollToNewest]);

  return (
    <FlatList
      ref={listRef}
      contentContainerStyle={styles.list}
      data={rows}
      keyExtractor={(row) => row.event.id}
      ListHeaderComponent={ListHeaderComponent ?? undefined}
      onScrollToIndexFailed={() => {
        /* estimate was off for a variable-height row — safe to ignore, the
           list is still fully scrollable by hand */
      }}
      ListEmptyComponent={
        <View style={styles.empty}>
          <Ionicons name={emptyIcon} size={32} color={colors.textMuted} />
          <Text style={styles.emptyText}>{emptyText}</Text>
        </View>
      }
      renderItem={({ item }) => (
        <TimelineRow
          row={item}
          onPress={() => router.push({ pathname: `/(app)/events/${item.event.id}`, params: { from: fromPath } })}
        />
      )}
    />
  );
}

function TimelineRow({ row, onPress }: { row: TimelineRowData; onPress: () => void }) {
  const date = new Date(`${row.isoDate}T00:00:00`);
  const weekday = date.toLocaleDateString("en-IN", { weekday: "short" });
  const day = date.getDate();
  const meta = eventTypeMeta(row.event.eventType);

  return (
    <>
      {row.showMonth ? <Text style={styles.monthHeader}>{formatMonthYear(date)}</Text> : null}
      <View style={styles.row}>
        <View style={styles.dateColumn}>
          {row.showDate ? (
            <>
              <Text style={styles.dateDay}>{day}</Text>
              <Text style={styles.dateWeekday}>{weekday}</Text>
            </>
          ) : null}
        </View>

        <View style={styles.spineColumn}>
          <View style={styles.spineLine} />
          <View style={styles.spineDot} />
        </View>

        <Pressable onPress={onPress} style={styles.eventBox} accessibilityRole="button">
          <View style={[styles.iconWrap, { backgroundColor: meta.bg }]}>
            <Ionicons name={meta.icon} size={18} color={meta.fg} />
          </View>
          <Text style={styles.eventName} numberOfLines={2}>
            {row.event.title}
          </Text>
        </Pressable>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  list: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    paddingBottom: spacing.xxl,
  },
  row: {
    flexDirection: "row",
  },
  monthHeader: {
    ...typography.heading,
    color: colors.primary,
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  dateColumn: {
    width: 44,
    alignItems: "flex-end",
    paddingTop: 2,
    paddingRight: spacing.sm,
  },
  dateDay: {
    ...typography.title,
    color: colors.text,
  },
  dateWeekday: {
    ...typography.caption,
    color: colors.textMuted,
    fontWeight: "700",
    marginTop: -2,
  },
  spineColumn: {
    width: 20,
    alignItems: "center",
  },
  spineLine: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: colors.border,
  },
  spineDot: {
    marginTop: 6,
    width: 14,
    height: 14,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    borderWidth: 3,
    borderColor: colors.background,
  },
  eventBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.sm + 2,
    marginBottom: spacing.md,
    marginLeft: spacing.xs,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  eventName: {
    ...typography.bodyBold,
    color: colors.text,
    flex: 1,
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
