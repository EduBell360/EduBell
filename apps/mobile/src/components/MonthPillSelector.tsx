import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, typography } from "@edubell/ui";
import { addMonths, formatMonthYear, formatMonthYearCapsule, startOfMonth } from "../utils/month";

export interface MonthPillSelectorProps {
  monthAnchor: Date;
  onChange: (nextAnchor: Date) => void;
}

const WINDOW = [-1, 0, 1];

/// How far back Pie/Grid can be browsed (explicit product decision — no
/// matching restriction going forward; a parent should always be able to
/// see upcoming months however far out).
const MAX_MONTHS_BACK = 2;

/// Replaces MonthNavigator's simple ‹ Month Year › stepper with a row of
/// month pills, shared by both the Pie (hidden for now, code kept) and
/// Calendar sides of Monthly View. Shows exactly 3 months — previous,
/// selected, next (per explicit feedback, down from a wider 5-month
/// window) — with the selected month in normal/active styling and the two
/// side months rendered at reduced opacity so they visually recede rather
/// than compete with the selected one. This is a fixed window centered on
/// monthAnchor (not a true free-scrolling list) — a deliberate
/// simplification: it always keeps the active month visually centered
/// without needing scroll-into-view ref plumbing, and the end chevrons
/// still step arbitrarily far via the same addMonths logic MonthNavigator
/// used. MonthGridCalendar additionally supports changing months via a
/// left/right swipe gesture on the grid itself, independent of these pills.
export function MonthPillSelector({ monthAnchor, onChange }: MonthPillSelectorProps) {
  const earliestMonth = addMonths(startOfMonth(new Date()), -MAX_MONTHS_BACK);
  const canGoBack = monthAnchor.getTime() > earliestMonth.getTime();

  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Previous month"
        accessibilityState={{ disabled: !canGoBack }}
        hitSlop={8}
        disabled={!canGoBack}
        onPress={() => onChange(addMonths(monthAnchor, -1))}
      >
        <Ionicons name="chevron-back" size={18} color={canGoBack ? colors.textMuted : colors.border} />
      </Pressable>

      <View style={styles.pills}>
        {WINDOW.map((delta) => {
          const month = addMonths(monthAnchor, delta);
          const isActive = delta === 0;
          // Only ever disables a side pill — the active (delta 0) pill is
          // never reachable below earliestMonth since onChange/the chevron
          // above never hands this component an out-of-range monthAnchor.
          const isDisabled = month.getTime() < earliestMonth.getTime();
          return (
            <Pressable
              key={delta}
              accessibilityRole="button"
              accessibilityLabel={formatMonthYear(month)}
              accessibilityState={{ selected: isActive, disabled: isDisabled }}
              disabled={isDisabled}
              onPress={() => onChange(month)}
              style={[styles.pill, isActive ? styles.pillActive : styles.pillSide, isDisabled && styles.pillDisabled]}
            >
              <Text style={[styles.pillLabel, isActive && styles.pillLabelActive]} numberOfLines={1}>
                {formatMonthYearCapsule(month)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Next month"
        hitSlop={8}
        onPress={() => onChange(addMonths(monthAnchor, 1))}
      >
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  pills: {
    flex: 1,
    flexDirection: "row",
    gap: spacing.xs,
    overflow: "hidden",
  },
  pill: {
    flex: 1,
    borderRadius: radius.pill,
    paddingVertical: spacing.xs + 2,
    paddingHorizontal: spacing.sm,
    backgroundColor: colors.brandBackground,
    alignItems: "center",
  },
  pillActive: {
    backgroundColor: colors.primary,
  },
  pillSide: {
    opacity: 0.5,
  },
  pillDisabled: {
    opacity: 0.25,
  },
  pillLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: "600",
  },
  pillLabelActive: {
    color: colors.primaryText,
    fontWeight: "700",
  },
});
