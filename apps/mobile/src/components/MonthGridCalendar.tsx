import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, typography } from "@edubell/ui";
import type { AcademicEvent, Child } from "@edubell/shared-types";
import { EventCard } from "./EventCard";
import { computeMonthBreakdown, eventsForDay } from "../utils/event-grouping";
import { daysInMonth, firstWeekdayOfMonth, formatDateLong, isSameMonth, isoDateForDay } from "../utils/month";

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/// Slightly darker than colors.dangerLight (which is very pale) so a
/// holiday day is clearly distinguishable at a glance — scoped to this
/// file rather than added to the shared theme, since it's a one-off
/// override just for this specific highlight.
const HOLIDAY_RED = "#FCA5A5";

export interface MonthGridCalendarProps {
  monthAnchor: Date;
  events: AcademicEvent[];
  children: Child[];
  /// Forwarded to Event Details as `from` so its back arrow can return here
  /// via router.replace() — encodes the current view+month (not just the
  /// bare tab route) so returning lands back on Calendar grid at the same
  /// month instead of resetting to the tab's default view (reported: "no
  /// way to come back to calendar view").
  fromPath: string;
}

/// The grid half of the Monthly View's Pie/Calendar toggle (both now live
/// on one page, (tabs)/monthly.tsx) — a conventional month grid (spec
/// wireframe screenshot: "all dates of current month... dates having
/// events marked in a different color and remaining dates marked in
/// grey"). Unlike the Pie side, tapping a day doesn't hand off to List
/// View — its events list inline, below the grid, on this same screen.
/// Months change only via MonthPillSelector's pills/chevrons — a
/// swipe-the-grid gesture was tried and reverted (didn't feel reliable in
/// practice), per explicit feedback.
export function MonthGridCalendar({ monthAnchor, events, children: _children, fromPath }: MonthGridCalendarProps) {
  const today = new Date();
  const isCurrentMonth = isSameMonth(monthAnchor, today);
  const [selectedDay, setSelectedDay] = useState<number | null>(isCurrentMonth ? today.getDate() : null);

  const breakdown = useMemo(() => computeMonthBreakdown(events, monthAnchor), [events, monthAnchor]);
  const totalDays = daysInMonth(monthAnchor);
  const leadingBlanks = firstWeekdayOfMonth(monthAnchor);
  const selectedDayEvents = selectedDay ? eventsForDay(events, monthAnchor, selectedDay) : [];

  const cells: Array<{ day: number } | null> = [
    ...Array.from({ length: leadingBlanks }, () => null),
    ...Array.from({ length: totalDays }, (_, i) => ({ day: i + 1 })),
  ];

  return (
    <View style={styles.container}>
      <View style={styles.weekdayRow}>
        {WEEKDAY_LABELS.map((label) => (
          <Text key={label} style={styles.weekdayLabel}>
            {label}
          </Text>
        ))}
      </View>

      <View style={styles.grid}>
        {cells.map((cell, index) => {
          if (!cell) return <View key={`blank-${index}`} style={styles.cell} />;
          const entry = breakdown.get(cell.day);
          const hasEvents = Boolean(entry && entry.total > 0);
          const hasHoliday = Boolean(entry?.hasHoliday);
          const isToday = isCurrentMonth && today.getDate() === cell.day;
          const isSelected = selectedDay === cell.day;
          return (
            <Pressable
              key={cell.day}
              style={styles.cell}
              onPress={() => setSelectedDay(cell.day)}
              accessibilityRole="button"
              accessibilityLabel={`${cell.day}${hasEvents ? `, ${entry?.total} events` : ", no events"}${hasHoliday ? ", holiday" : ""}`}
            >
              {/* A small circular badge carries the visual state (reference
                  screenshot: only has-events/today/selected days get a ring
                  or fill, plain days stay bare text) rather than the whole
                  square cell being tinted. Fill priority: holiday (a
                  specific, rarer fact) > has-events > no fill — today used to
                  take over the fill too, which hid a has-events day's own
                  color the moment it was also today (reported: "today's
                  events not visible from color coding"). Today is now a
                  separate yellow ring drawn around the badge. The
                  selected-day border is suppressed on today specifically —
                  today defaults to selected on load, so the dark-green
                  selected ring stacked with the yellow today ring produced
                  two concentric borders squeezing out any visible fill at
                  this badge size (reported: "doesn't show green filled, just
                  a green border and a yellow border"). The yellow ring alone
                  already marks today as the active day, so no separate
                  selected indicator is needed on top of it. */}
              <View style={[styles.todayRing, isToday && styles.todayRingVisible]}>
                <View
                  style={[
                    styles.dayBadge,
                    hasHoliday ? styles.dayBadgeHoliday : hasEvents ? styles.dayBadgeActive : null,
                    isSelected && !isToday && styles.dayBadgeSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.dayLabel,
                      (hasHoliday || hasEvents) && (hasHoliday ? styles.dayLabelHoliday : styles.dayLabelActive),
                    ]}
                  >
                    {cell.day}
                  </Text>
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.legend}>
        <LegendSwatch color={colors.primary} label="Has events" />
        <LegendSwatch color={HOLIDAY_RED} label="Holiday" />
        <LegendSwatch color={colors.brandBackground} label="No events" />
        <LegendSwatch color={colors.accentYellow} label="Today" ring />
      </View>

      <View style={styles.eventsSection}>
        {selectedDay === null ? (
          <Text style={styles.hint}>Tap a date to see its events.</Text>
        ) : (
          <>
            <Text style={styles.eventsHeading}>{formatDateLong(isoDateForDay(monthAnchor, selectedDay))}</Text>
            {selectedDayEvents.length === 0 ? (
              <View style={styles.empty}>
                <Ionicons name="calendar-outline" size={28} color={colors.textMuted} />
                <Text style={styles.hint}>No events on this day.</Text>
              </View>
            ) : (
              selectedDayEvents.map((event) => (
                <EventCard
                  key={event.id}
                  event={event}
                  onPress={() => router.push({ pathname: `/(app)/events/${event.id}`, params: { from: fromPath } })}
                />
              ))
            )}
          </>
        )}
      </View>
    </View>
  );
}

function LegendSwatch({ color, label, ring = false }: { color: string; label: string; ring?: boolean }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, ring ? { borderWidth: 2, borderColor: color } : { backgroundColor: color }]} />
      <Text style={styles.legendLabel}>{label}</Text>
    </View>
  );
}

const CELL_SIZE = `${100 / 7}%` as const;

const styles = StyleSheet.create({
  container: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  weekdayRow: {
    flexDirection: "row",
  },
  weekdayLabel: {
    width: CELL_SIZE,
    textAlign: "center",
    ...typography.caption,
    color: colors.primary,
    fontWeight: "700",
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  cell: {
    width: CELL_SIZE,
    aspectRatio: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  // Wraps dayBadge with a transparent ring by default so toggling isToday
  // only swaps border color/width, never the box's size/position in the
  // grid — the ring sits just outside the badge (padding) rather than on
  // it, so it stays visible underneath the badge's own fill and the
  // selected-day border ring (both layered on the badge itself, one level
  // in) regardless of which fill color the day has.
  todayRing: {
    padding: 2,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: "transparent",
  },
  todayRingVisible: {
    borderColor: colors.accentYellow,
  },
  dayBadge: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  dayBadgeActive: {
    backgroundColor: colors.primary,
  },
  dayBadgeHoliday: {
    backgroundColor: HOLIDAY_RED,
  },
  dayBadgeSelected: {
    borderWidth: 2,
    borderColor: colors.primaryDark,
  },
  dayLabel: {
    ...typography.body,
    color: colors.text,
  },
  dayLabelActive: {
    color: colors.primaryText,
    fontWeight: "700",
  },
  dayLabelHoliday: {
    color: colors.primaryText,
    fontWeight: "700",
  },
  legend: {
    flexDirection: "row",
    gap: spacing.md,
    flexWrap: "wrap",
    justifyContent: "center",
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xxs,
  },
  legendDot: {
    width: 12,
    height: 12,
    borderRadius: radius.pill,
  },
  legendLabel: {
    ...typography.caption,
    color: colors.textMuted,
  },
  eventsSection: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
    gap: spacing.xs,
  },
  eventsHeading: {
    ...typography.heading,
    color: colors.text,
    marginBottom: spacing.xs,
  },
  hint: {
    ...typography.body,
    color: colors.textMuted,
    textAlign: "center",
  },
  empty: {
    alignItems: "center",
    paddingVertical: spacing.lg,
    gap: spacing.sm,
  },
});
