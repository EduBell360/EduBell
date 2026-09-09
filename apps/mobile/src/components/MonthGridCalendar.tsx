import { useMemo, useRef, useState } from "react";
import { PanResponder, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, typography } from "@edubell/ui";
import type { AcademicEvent, Child } from "@edubell/shared-types";
import { EventCard } from "./EventCard";
import { computeMonthBreakdown, eventsForDay } from "../utils/event-grouping";
import { addMonths, daysInMonth, firstWeekdayOfMonth, formatDateLong, isSameMonth, isoDateForDay } from "../utils/month";

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/// Minimum horizontal drag (px) before a swipe counts as a month change —
/// tuned generously above typical scroll jitter so a genuine vertical
/// scroll inside the ScrollView this renders in never gets misread as a
/// swipe.
const SWIPE_THRESHOLD = 60;

export interface MonthGridCalendarProps {
  monthAnchor: Date;
  events: AcademicEvent[];
  children: Child[];
  /// Lets the grid change months via a left/right finger swipe, independent
  /// of MonthPillSelector's tap targets (explicit feedback: "swap the
  /// months with finger... without using the top capsules"). No gesture
  /// library added — plain PanResponder (React Native core), matching this
  /// repo's established no-new-native-dependency convention.
  onSwipeMonthChange: (nextAnchor: Date) => void;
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
export function MonthGridCalendar({ monthAnchor, events, children, onSwipeMonthChange, fromPath }: MonthGridCalendarProps) {
  const today = new Date();
  const isCurrentMonth = isSameMonth(monthAnchor, today);
  const [selectedDay, setSelectedDay] = useState<number | null>(isCurrentMonth ? today.getDate() : null);

  const panResponder = useRef(
    PanResponder.create({
      // *Capture* handlers (not the bubble-phase onMoveShouldSetPanResponder)
      // so this container claims a clearly-horizontal drag BEFORE a day
      // cell's own Pressable gets to negotiate the responder — otherwise a
      // swipe starting on top of a day cell never reaches this handler at
      // all, which is why the first version of this only worked when
      // starting a drag on empty space (reported: swipe only worked via the
      // top capsules). onPanResponderTerminationRequest:false keeps the
      // gesture once granted, so a day cell's Pressable can't steal it back
      // mid-swipe.
      onMoveShouldSetPanResponderCapture: (_event, gesture) =>
        Math.abs(gesture.dx) > 20 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5,
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_event, gesture) => {
        if (gesture.dx <= -SWIPE_THRESHOLD) onSwipeMonthChange(addMonths(monthAnchor, 1));
        else if (gesture.dx >= SWIPE_THRESHOLD) onSwipeMonthChange(addMonths(monthAnchor, -1));
      },
    }),
  ).current;

  const breakdown = useMemo(() => computeMonthBreakdown(events, monthAnchor), [events, monthAnchor]);
  const totalDays = daysInMonth(monthAnchor);
  const leadingBlanks = firstWeekdayOfMonth(monthAnchor);
  const selectedDayEvents = selectedDay ? eventsForDay(events, monthAnchor, selectedDay) : [];

  const cells: Array<{ day: number } | null> = [
    ...Array.from({ length: leadingBlanks }, () => null),
    ...Array.from({ length: totalDays }, (_, i) => ({ day: i + 1 })),
  ];

  return (
    <View style={styles.container} {...panResponder.panHandlers}>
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
                  square cell being tinted. A holiday event on the day
                  overrides the usual green fill with light red. */}
              <View
                style={[
                  styles.dayBadge,
                  hasEvents && (hasHoliday ? styles.dayBadgeHoliday : styles.dayBadgeActive),
                  isSelected ? styles.dayBadgeSelected : isToday && styles.dayBadgeToday,
                ]}
              >
                <Text style={[styles.dayLabel, hasEvents && (hasHoliday ? styles.dayLabelHoliday : styles.dayLabelActive)]}>
                  {cell.day}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.legend}>
        <LegendSwatch color={colors.primary} label="Has events" />
        <LegendSwatch color={colors.dangerLight} label="Holiday" />
        <LegendSwatch color={colors.brandBackground} label="No events" />
        <LegendSwatch color={colors.accentBlue} label="Today" />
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

function LegendSwatch({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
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
    backgroundColor: colors.dangerLight,
  },
  dayBadgeToday: {
    borderWidth: 2,
    borderColor: colors.accentBlue,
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
    color: colors.danger,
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
