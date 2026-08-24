import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Text as SvgText } from "react-native-svg";
import { Button, colors, radius, spacing, typography } from "@edubell/ui";
import type { AcademicEvent, Child } from "@edubell/shared-types";
import { computeMonthBreakdown } from "../utils/event-grouping";
import { daysInMonth, isSameMonth, isoDateForDay } from "../utils/month";

const SIZE = 280;
const CENTER = SIZE / 2;
const RING_RADIUS = 108;
const DOT_RADIUS = 15;
const CENTER_CIRCLE_DIAMETER = 148;

export interface MonthlyPieViewProps {
  monthAnchor: Date;
  events: AcademicEvent[];
  children: Child[];
  onShowDetails: (date: string) => void;
}

/// The "Monthly (Pie) View" tab (spec wireframe screenshot): a ring of
/// day-of-month dots around a center circle. Dot fill encodes
/// presence/status only (grey = no events, filled = has events, a
/// highlighted ring = today); a small count badge on top shows the exact
/// total per the user's "date circles will show number of total events"
/// requirement — reconciling both without overloading the day-number label
/// itself with a second meaning.
export function MonthlyPieView({ monthAnchor, events, children, onShowDetails }: MonthlyPieViewProps) {
  const today = new Date();
  const isCurrentMonth = isSameMonth(monthAnchor, today);
  const [selectedDay, setSelectedDay] = useState<number | null>(isCurrentMonth ? today.getDate() : null);

  const breakdown = useMemo(() => computeMonthBreakdown(events, monthAnchor), [events, monthAnchor]);
  const totalDays = daysInMonth(monthAnchor);
  const selectedEntry = selectedDay ? breakdown.get(selectedDay) : undefined;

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
      return { day, x, y, hasEvents, isToday, isSelected, count: entry?.total ?? 0 };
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
              fill={dot.isSelected ? colors.primaryDark : dot.hasEvents ? colors.primary : colors.border}
              stroke={dot.isToday ? colors.accentYellow : "none"}
              strokeWidth={dot.isToday ? 3 : 0}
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
              fill={dot.hasEvents || dot.isSelected ? colors.primaryText : colors.textMuted}
              textAnchor="middle"
              onPress={() => setSelectedDay(dot.day)}
            >
              {dot.day}
            </SvgText>
          ))}
          {dots
            .filter((dot) => dot.count > 0)
            .map((dot) => {
              const bx = dot.x + DOT_RADIUS * 0.72;
              const by = dot.y - DOT_RADIUS * 0.72;
              return (
                <Circle key={`${dot.day}-badge`} cx={bx} cy={by} r={8} fill={colors.danger} />
              );
            })}
          {dots
            .filter((dot) => dot.count > 0)
            .map((dot) => {
              const bx = dot.x + DOT_RADIUS * 0.72;
              const by = dot.y - DOT_RADIUS * 0.72;
              return (
                <SvgText key={`${dot.day}-badge-label`} x={bx} y={by + 3.5} fontSize={9} fontWeight="700" fill="#FFFFFF" textAnchor="middle">
                  {dot.count}
                </SvgText>
              );
            })}
        </Svg>

        <View style={styles.centerCircle} pointerEvents="none">
          {selectedDay === null ? (
            <Text style={styles.centerHint}>Tap a date</Text>
          ) : !selectedEntry || selectedEntry.total === 0 ? (
            <>
              <Text style={styles.centerDay}>{selectedDay}</Text>
              <Text style={styles.centerHint}>No events</Text>
            </>
          ) : (
            <>
              <Text style={styles.centerDay}>{selectedDay}</Text>
              <Text style={styles.centerTotal}>{selectedEntry.total} event{selectedEntry.total === 1 ? "" : "s"}</Text>
              {children
                .filter((child) => (selectedEntry.byChild.get(child.id) ?? 0) > 0)
                .map((child) => (
                  <Text key={child.id} style={styles.centerChild} numberOfLines={1}>
                    {child.firstName}: {selectedEntry.byChild.get(child.id)}
                  </Text>
                ))}
            </>
          )}
        </View>
      </View>

      <View style={styles.legend}>
        <LegendDot color={colors.primary} label="Has events" />
        <LegendDot color={colors.border} label="No events" />
        <LegendDot color={colors.accentYellow} label="Today" outline />
      </View>

      <Button
        label="Show details"
        onPress={() => selectedDay !== null && onShowDetails(isoDateForDay(monthAnchor, selectedDay))}
        disabled={selectedDay === null}
      />
    </View>
  );
}

function LegendDot({ color, label, outline }: { color: string; label: string; outline?: boolean }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendSwatch, outline ? { borderColor: color, borderWidth: 2 } : { backgroundColor: color }]} />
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
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.sm,
  },
  centerDay: {
    ...typography.title,
    color: colors.text,
  },
  centerTotal: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: "700",
    marginBottom: spacing.xxs,
  },
  centerHint: {
    ...typography.caption,
    color: colors.textMuted,
  },
  centerChild: {
    ...typography.caption,
    color: colors.text,
    maxWidth: CENTER_CIRCLE_DIAMETER - spacing.md,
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
});
