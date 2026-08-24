import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Button, colors, radius, spacing, typography } from "@edubell/ui";
import type { AcademicEvent, Child } from "@edubell/shared-types";
import { computeMonthBreakdown } from "../utils/event-grouping";
import { daysInMonth, firstWeekdayOfMonth, isSameMonth, isoDateForDay } from "../utils/month";

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export interface MonthGridCalendarProps {
  monthAnchor: Date;
  events: AcademicEvent[];
  children: Child[];
  onShowDetails: (date: string) => void;
}

/// The "Calendar View" tab — a conventional month grid (spec wireframe
/// screenshot: "all dates of current month... dates having events marked
/// in a different color and remaining dates marked in grey"). Tapping a day
/// mirrors the Monthly (Pie) View's interaction for consistency: select →
/// inline summary → "Show details" into List View, rather than a bare
/// visual-only grid.
export function MonthGridCalendar({ monthAnchor, events, children, onShowDetails }: MonthGridCalendarProps) {
  const today = new Date();
  const isCurrentMonth = isSameMonth(monthAnchor, today);
  const [selectedDay, setSelectedDay] = useState<number | null>(isCurrentMonth ? today.getDate() : null);

  const breakdown = useMemo(() => computeMonthBreakdown(events, monthAnchor), [events, monthAnchor]);
  const totalDays = daysInMonth(monthAnchor);
  const leadingBlanks = firstWeekdayOfMonth(monthAnchor);
  const selectedEntry = selectedDay ? breakdown.get(selectedDay) : undefined;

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
          const isToday = isCurrentMonth && today.getDate() === cell.day;
          const isSelected = selectedDay === cell.day;
          return (
            <Pressable
              key={cell.day}
              style={[
                styles.cell,
                styles.dayCell,
                hasEvents && styles.dayCellActive,
                isSelected && styles.dayCellSelected,
                isToday && styles.dayCellToday,
              ]}
              onPress={() => setSelectedDay(cell.day)}
              accessibilityRole="button"
              accessibilityLabel={`${cell.day}${hasEvents ? `, ${entry?.total} events` : ", no events"}`}
            >
              <Text
                style={[styles.dayLabel, hasEvents && styles.dayLabelActive, isSelected && styles.dayLabelSelected]}
              >
                {cell.day}
              </Text>
              {hasEvents ? <View style={styles.dayDot} /> : null}
            </Pressable>
          );
        })}
      </View>

      <View style={styles.summary}>
        {selectedDay === null ? (
          <Text style={styles.summaryHint}>Tap a date to see its events.</Text>
        ) : !selectedEntry || selectedEntry.total === 0 ? (
          <Text style={styles.summaryHint}>No events on {selectedDay}.</Text>
        ) : (
          <View>
            <Text style={styles.summaryTotal}>
              {selectedEntry.total} event{selectedEntry.total === 1 ? "" : "s"} on {selectedDay}
            </Text>
            {children
              .filter((child) => (selectedEntry.byChild.get(child.id) ?? 0) > 0)
              .map((child) => (
                <Text key={child.id} style={styles.summaryChild}>
                  {child.firstName}: {selectedEntry.byChild.get(child.id)}
                </Text>
              ))}
          </View>
        )}
      </View>

      <Button
        label="Show details"
        onPress={() => selectedDay !== null && onShowDetails(isoDateForDay(monthAnchor, selectedDay))}
        disabled={selectedDay === null}
      />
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
    color: colors.textMuted,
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
  dayCell: {
    borderRadius: radius.md,
  },
  dayCellActive: {
    backgroundColor: colors.primaryLight,
  },
  dayCellSelected: {
    backgroundColor: colors.primary,
  },
  dayCellToday: {
    borderWidth: 2,
    borderColor: colors.accentYellow,
  },
  dayLabel: {
    ...typography.body,
    color: colors.textMuted,
  },
  dayLabelActive: {
    color: colors.text,
    fontWeight: "700",
  },
  dayLabelSelected: {
    color: colors.primaryText,
  },
  dayDot: {
    width: 5,
    height: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    marginTop: 2,
  },
  summary: {
    minHeight: 44,
    justifyContent: "center",
  },
  summaryHint: {
    ...typography.body,
    color: colors.textMuted,
    textAlign: "center",
  },
  summaryTotal: {
    ...typography.bodyBold,
    color: colors.text,
    marginBottom: spacing.xxs,
  },
  summaryChild: {
    ...typography.caption,
    color: colors.textMuted,
  },
});
