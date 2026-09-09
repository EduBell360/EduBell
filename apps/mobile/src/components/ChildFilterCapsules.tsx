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
/// single-select. Deliberately uses its own blue/yellow color pair rather
/// than MonthPillSelector's cream/green (explicit feedback: should be a
/// different color family so the two capsule rows read as distinct
/// controls, not duplicates). Selecting a child scopes the grid (and its
/// inline day-events list, since both derive from the same filtered events
/// array) to just that child's events.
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
    paddingHorizontal: spacing.md,
    minWidth: 60,
    alignItems: "center",
    // Light blue tint (distinct from MonthPillSelector's cream/green).
    backgroundColor: "#E4ECF5",
  },
  pillActive: {
    backgroundColor: colors.accentYellow,
  },
  pillLabel: {
    ...typography.caption,
    // Darkened accentBlue for contrast against the light tint above.
    color: "#3D5D80",
    fontWeight: "600",
  },
  pillLabelActive: {
    color: colors.text,
    fontWeight: "700",
  },
});
