import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, typography } from "@edubell/ui";
import { addMonths, formatMonthYear, isSameMonth } from "../utils/month";

export interface MonthPillSelectorProps {
  monthAnchor: Date;
  onChange: (nextAnchor: Date) => void;
}

const WINDOW = [-2, -1, 0, 1, 2];

/// Replaces MonthNavigator's simple ‹ Month Year › stepper with a row of
/// month pills (reference screenshot: "July 2026 | August 2026 | September
/// 2..."), shared by both the Pie and Calendar sides of Monthly View. This
/// is a fixed window centered on monthAnchor (not a true free-scrolling
/// list) — a deliberate simplification: it always keeps the active month
/// visually centered without needing scroll-into-view ref plumbing, and the
/// end chevrons still step arbitrarily far via the same addMonths logic
/// MonthNavigator used.
export function MonthPillSelector({ monthAnchor, onChange }: MonthPillSelectorProps) {
  const today = new Date();

  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Previous month"
        hitSlop={8}
        onPress={() => onChange(addMonths(monthAnchor, -1))}
      >
        <Ionicons name="chevron-back" size={18} color={colors.textMuted} />
      </Pressable>

      <View style={styles.pills}>
        {WINDOW.map((delta) => {
          const month = addMonths(monthAnchor, delta);
          const isActive = delta === 0;
          const isCurrent = isSameMonth(month, today);
          return (
            <Pressable
              key={delta}
              accessibilityRole="button"
              accessibilityLabel={formatMonthYear(month)}
              accessibilityState={{ selected: isActive }}
              onPress={() => onChange(month)}
              style={[styles.pill, isActive && styles.pillActive]}
            >
              <Text style={[styles.pillLabel, isActive && styles.pillLabelActive, isCurrent && !isActive && styles.pillLabelCurrent]} numberOfLines={1}>
                {formatMonthYear(month)}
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
  pillLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: "600",
  },
  pillLabelActive: {
    color: colors.primaryText,
    fontWeight: "700",
  },
  pillLabelCurrent: {
    color: colors.accentBlue,
  },
});
