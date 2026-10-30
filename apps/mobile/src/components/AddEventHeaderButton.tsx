import { Pressable, StyleSheet, Text } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, typography } from "@edubell/ui";

/// The header's "Add Event" affordance (spec: "appears on all pages"),
/// shared by every top-level tab screen (Home/Inbox/Calendar/History) as
/// ScreenHeader's `trailing` slot so it never drifts between screens. One
/// consistent style everywhere — a solid-green pill with a plus icon and
/// "Add Event" label (read together as "+ Add Event") — per explicit
/// instruction that every screen's button look the same; still opens the
/// same Add Event page (Camera/Upload/manual entry options).
export function AddEventHeaderButton() {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Add Event"
      hitSlop={12}
      onPress={() => router.push("/(app)/events/add")}
      style={styles.button}
    >
      <Ionicons name="add-circle" size={20} color={colors.primaryText} />
      <Text style={styles.label}>Add Event</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  label: {
    ...typography.bodyBold,
    color: colors.primaryText,
  },
});
