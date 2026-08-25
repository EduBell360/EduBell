import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Circle, Text as SvgText } from "react-native-svg";
import { colors, radius, spacing, typography } from "@edubell/ui";
import type { AcademicEvent, Child } from "@edubell/shared-types";
import { EventCard } from "./EventCard";
import { computeMonthBreakdown, eventsForDay } from "../utils/event-grouping";
import { daysInMonth, formatFullDate, formatWeekdayLong, isSameMonth, isoDateForDay } from "../utils/month";

const SIZE = 300;
const CENTER = SIZE / 2;
const RING_RADIUS = 134;
const DOT_RADIUS = 13;
// Sized relative to the ring so the bubble reads as the dominant element
// (reference screenshot) while leaving a small gap to the dots rather than
// overlapping them.
const CENTER_CIRCLE_DIAMETER = 200;
const TAIL_SIZE = 22;

export interface MonthlyPieViewProps {
  monthAnchor: Date;
  events: AcademicEvent[];
  children: Child[];
}

/// The "Pie Chart View" half of Monthly View: a ring of day-of-month dots
/// around a center speech-bubble. Dots are spaced wide enough (RING_RADIUS
/// vs. DOT_RADIUS chosen so even a 31-day month's dots don't touch) and
/// color-coded purely on presence — green for a day with events, cream for
/// none, a blue ring around today/selection — with just the day-of-month
/// number printed inside, no separate count badge. Unlike the old "Show
/// details" hand-off to List View, tapping a day lists its events inline
/// below the dial on this same screen — mirroring Calendar View's inline
/// list exactly, per explicit instruction.
export function MonthlyPieView({ monthAnchor, events, children }: MonthlyPieViewProps) {
  const today = new Date();
  const isCurrentMonth = isSameMonth(monthAnchor, today);
  const [selectedDay, setSelectedDay] = useState<number | null>(isCurrentMonth ? today.getDate() : null);

  const breakdown = useMemo(() => computeMonthBreakdown(events, monthAnchor), [events, monthAnchor]);
  const totalDays = daysInMonth(monthAnchor);
  const selectedEntry = selectedDay ? breakdown.get(selectedDay) : undefined;
  const selectedDayEvents = selectedDay ? eventsForDay(events, monthAnchor, selectedDay) : [];

  const dots = useMemo(() => {
    return Array.from({ length: totalDays }, (_, i) => {
      const day = i + 1;
      const angle = (i / totalDays) * 2 * Math.PI - Math.PI / 2;
      const x = CENTER + RING_RADIUS * Math.cos(angle);
      const y = CENTER + RING_RADIUS * Math.sin(angle);
      const entry = breakdown.get(day);
      const hasEvents = Boolean(entry && entry.total > 0);
      const isToday = isCurrentMonth && today.getDate() === day;
      const isSelected = selectedDay === day;
      return { day, x, y, hasEvents, isToday, isSelected };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalDays, breakdown, selectedDay, isCurrentMonth]);

  return (
    <View style={styles.container}>
      <View style={styles.dialWrap}>
        <Svg width={SIZE} height={SIZE}>
          {dots.map((dot) => (
            <Circle
              key={dot.day}
              cx={dot.x}
              cy={dot.y}
              r={DOT_RADIUS}
              fill={dot.hasEvents ? colors.primary : colors.brandBackground}
              stroke={dot.isSelected ? colors.primaryDark : dot.isToday ? colors.accentBlue : "none"}
              strokeWidth={dot.isSelected || dot.isToday ? 3 : 0}
              onPress={() => setSelectedDay(dot.day)}
            />
          ))}
          {dots.map((dot) => (
            <SvgText
              key={`${dot.day}-label`}
              x={dot.x}
              y={dot.y + 4}
              fontSize={11}
              fontWeight="700"
              fill={dot.hasEvents ? colors.primaryText : colors.text}
              textAnchor="middle"
              onPress={() => setSelectedDay(dot.day)}
            >
              {dot.day}
            </SvgText>
          ))}
        </Svg>

        <View style={styles.centerCircle} pointerEvents="none">
          <View style={styles.centerTail} />
          {selectedDay === null ? (
            <Text style={styles.centerHint}>Tap a date</Text>
          ) : (
            <>
              <Text style={styles.centerWeekday}>{formatWeekdayLong(monthAnchor, selectedDay)}</Text>
              <Text style={styles.centerDate}>{formatFullDate(isoDateForDay(monthAnchor, selectedDay))}</Text>
              {!selectedEntry || selectedEntry.total === 0 ? (
                <Text style={styles.centerStatus}>Status: No events on this day</Text>
              ) : (
                <>
                  <Text style={styles.centerStatus}>
                    Status: {selectedEntry.total} event{selectedEntry.total === 1 ? "" : "s"}
                  </Text>
                  {children
                    .filter((child) => (selectedEntry.byChild.get(child.id) ?? 0) > 0)
                    .map((child) => (
                      <Text key={child.id} style={styles.centerChild} numberOfLines={1}>
                        {child.firstName}: {selectedEntry.byChild.get(child.id)}
                      </Text>
                    ))}
                </>
              )}
            </>
          )}
        </View>
      </View>

      <View style={styles.legend}>
        <LegendDot color={colors.primary} label="Has events" />
        <LegendDot color={colors.brandBackground} label="No events" />
        <LegendDot color={colors.accentBlue} label="Today" />
      </View>

      <View style={styles.eventsSection}>
        {selectedDay === null ? (
          <Text style={styles.hint}>Tap a date to see its events.</Text>
        ) : (
          <>
            <Text style={styles.eventsHeading}>{formatFullDate(isoDateForDay(monthAnchor, selectedDay))}</Text>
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
                  onPress={() =>
                    router.push({ pathname: `/(app)/events/${event.id}`, params: { from: "/(app)/(tabs)/monthly" } })
                  }
                />
              ))
            )}
          </>
        )}
      </View>
    </View>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendSwatch, { backgroundColor: color }]} />
      <Text style={styles.legendLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    padding: spacing.lg,
    gap: spacing.md,
  },
  dialWrap: {
    width: SIZE,
    height: SIZE,
    alignItems: "center",
    justifyContent: "center",
  },
  centerCircle: {
    position: "absolute",
    width: CENTER_CIRCLE_DIAMETER,
    height: CENTER_CIRCLE_DIAMETER,
    borderRadius: CENTER_CIRCLE_DIAMETER / 2,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.md,
  },
  // Lightweight speech-bubble tail: a rotated square peeking out from
  // behind the circle's bottom-right edge, no SVG path needed.
  centerTail: {
    position: "absolute",
    width: TAIL_SIZE,
    height: TAIL_SIZE,
    backgroundColor: colors.primary,
    borderBottomRightRadius: 4,
    transform: [{ rotate: "45deg" }],
    right: CENTER_CIRCLE_DIAMETER * 0.16,
    bottom: -TAIL_SIZE * 0.35,
    zIndex: -1,
  },
  centerWeekday: {
    ...typography.body,
    color: "rgba(255,255,255,0.85)",
  },
  centerDate: {
    ...typography.heading,
    color: colors.primaryText,
    textAlign: "center",
    marginTop: 2,
    marginBottom: spacing.xxs,
  },
  centerHint: {
    ...typography.caption,
    color: "rgba(255,255,255,0.85)",
  },
  centerStatus: {
    ...typography.caption,
    color: "rgba(255,255,255,0.85)",
    textAlign: "center",
  },
  centerChild: {
    ...typography.caption,
    color: colors.primaryText,
    fontWeight: "700",
    maxWidth: CENTER_CIRCLE_DIAMETER - spacing.lg,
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
  legendSwatch: {
    width: 12,
    height: 12,
    borderRadius: radius.pill,
  },
  legendLabel: {
    ...typography.caption,
    color: colors.textMuted,
  },
  eventsSection: {
    width: "100%",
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
