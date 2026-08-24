import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, typography } from "@edubell/ui";
import { addMonths, formatMonthYear } from "../utils/month";

export interface MonthNavigatorProps {
  monthAnchor: Date;
  onChange: (nextAnchor: Date) => void;
}

/// Prev/next month stepper shared by the Monthly (Pie) View and the
/// Calendar View — plain text/arrows, no native month-picker dependency
/// (matches this repo's established date-input convention).
export function MonthNavigator({ monthAnchor, onChange }: MonthNavigatorProps) {
  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Previous month"
        hitSlop={8}
        style={styles.arrow}
        onPress={() => onChange(addMonths(monthAnchor, -1))}
      >
        <Ionicons name="chevron-back" size={20} color={colors.text} />
      </Pressable>
      <Text style={styles.label}>{formatMonthYear(monthAnchor)}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Next month"
        hitSlop={8}
        style={styles.arrow}
        onPress={() => onChange(addMonths(monthAnchor, 1))}
      >
        <Ionicons name="chevron-forward" size={20} color={colors.text} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  arrow: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  label: {
    ...typography.heading,
    color: colors.text,
    minWidth: 150,
    textAlign: "center",
  },
});
