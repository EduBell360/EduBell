import { Pressable, StyleSheet, Text } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, typography } from "@edubell/ui";

export interface AddEventHeaderButtonProps {
  /// "compact" (default, Monthly/History) is the small plus-icon-plus-label
  /// affordance. "large" (Home, per explicit instruction: "a small cross...
  /// change it to a larger Upload button, easier for user to click") is a
  /// solid-green pill with more generous tap padding.
  size?: "compact" | "large";
}

/// The header's "Add Event" affordance (spec: "appears on all pages"),
/// shared by every top-level tab screen (List/Monthly/History) as
/// ScreenHeader's `trailing` slot so it never drifts between screens.
/// Shows a plus icon plus an "Upload" label (per explicit instruction) —
/// still opens the same Add Event page, which has Camera/Upload/manual
/// entry options; the label itself, not the destination, changed.
export function AddEventHeaderButton({ size = "compact" }: AddEventHeaderButtonProps) {
  const large = size === "large";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Upload"
      hitSlop={12}
      onPress={() => router.push("/(app)/events/add")}
      style={large ? styles.buttonLarge : styles.button}
    >
      <Ionicons name="add-circle" size={large ? 20 : 22} color={large ? colors.primaryText : colors.primary} />
      <Text style={large ? styles.labelLarge : styles.label}>Upload</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xxs,
  },
  label: {
    ...typography.bodyBold,
    color: colors.primary,
  },
  buttonLarge: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  labelLarge: {
    ...typography.bodyBold,
    color: colors.primaryText,
  },
});
