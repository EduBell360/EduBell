import { Pressable } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "@edubell/ui";

/// The header's "Add Event" affordance (spec: "appears on all pages"),
/// shared by every top-level tab screen (List/Monthly/Calendar/History) as
/// ScreenHeader's `trailing` slot so it never drifts between screens.
export function AddEventHeaderButton() {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Add Event"
      hitSlop={12}
      onPress={() => router.push("/(app)/events/add")}
    >
      <Ionicons name="add-circle" size={26} color={colors.primary} />
    </Pressable>
  );
}
