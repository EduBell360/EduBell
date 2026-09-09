import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, radius, spacing, typography } from "@edubell/ui";
import type { Child } from "@edubell/shared-types";

export interface ChildFilterCapsulesProps {
  children: Child[];
  selectedChildId: string | null;
  onChange: (childId: string | null) => void;
}

/// Calendar grid view's per-child filter row (spec: "capsules above the
/// month capsules for each child") — an "All" capsule plus one per child,
/// single-select, styled to match MonthPillSelector's pill look-and-feel
/// since both sit in the same header band. Selecting a child scopes the
/// grid (and its inline day-events list, since both derive from the same
/// filtered events array) to just that child's events.
export function ChildFilterCapsules({ children, selectedChildId, onChange }: ChildFilterCapsulesProps) {
  if (children.length === 0) return null;

  return (
    <View style={styles.container}>
      <Capsule label="All" active={selectedChildId === null} onPress={() => onChange(null)} />
      {children.map((child) => (
        <Capsule
          key={child.id}
          label={child.firstName}
          active={selectedChildId === child.id}
          onPress={() => onChange(child.id)}
        />
      ))}
    </View>
  );
}

function Capsule({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.pill, active && styles.pillActive]}
    >
      <Text style={[styles.pillLabel, active && styles.pillLabelActive]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.sm,
  },
  pill: {
    borderRadius: radius.pill,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm + 4,
    backgroundColor: colors.brandBackground,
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
});
