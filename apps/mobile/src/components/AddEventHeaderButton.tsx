import { Pressable, StyleSheet, Text } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, typography } from "@edubell/ui";

/// The header's "Add Event" affordance (spec: "appears on all pages"),
/// shared by every top-level tab screen (List/Monthly/History) as
/// ScreenHeader's `trailing` slot so it never drifts between screens.
/// Shows a plus icon plus an "Upload" label (per explicit instruction) —
/// still opens the same Add Event page, which has Camera/Upload/manual
/// entry options; the label itself, not the destination, changed.
export function AddEventHeaderButton() {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Upload"
      hitSlop={12}
      onPress={() => router.push("/(app)/events/add")}
      style={styles.button}
    >
      <Ionicons name="add-circle" size={22} color={colors.primary} />
      <Text style={styles.label}>Upload</Text>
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
});
