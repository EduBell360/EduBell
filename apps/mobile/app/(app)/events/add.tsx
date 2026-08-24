import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, shadow, spacing, typography } from "@edubell/ui";
import { ScreenHeader } from "../../../src/components/ScreenHeader";

/// Add Event chooser (spec wireframe: header's "Add event" button on every
/// page). Per the user's explicit instruction, document upload now lives
/// inside this flow rather than as its own separate drawer destination —
/// both options route into the existing, unmodified flows (manual entry:
/// events/add-manual.tsx, upload: documents/upload.tsx).
export default function AddEventChooserScreen() {
  return (
    <View style={styles.screen}>
      <ScreenHeader title="Add Event" mode="back" />
      <View style={styles.container}>
        <Text style={styles.subheading}>How would you like to add this event?</Text>

        <ChooserOption
          icon="cloud-upload"
          label="Upload a document"
          note="A circular, notice, or screenshot — we'll extract the details"
          onPress={() => router.push("/(app)/documents/upload")}
        />
        <ChooserOption
          icon="create"
          label="Enter manually"
          note="Type in the event details yourself"
          onPress={() => router.push("/(app)/events/add-manual")}
        />
      </View>
    </View>
  );
}

function ChooserOption({
  icon,
  label,
  note,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  note: string;
  onPress: () => void;
}) {
  return (
    <Pressable style={({ pressed }) => [styles.option, pressed && styles.optionPressed]} onPress={onPress} accessibilityRole="button">
      <View style={styles.optionIcon}>
        <Ionicons name={icon} size={22} color={colors.primary} />
      </View>
      <View style={styles.optionBody}>
        <Text style={styles.optionLabel}>{label}</Text>
        <Text style={styles.optionNote}>{note}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    padding: spacing.lg,
  },
  subheading: {
    ...typography.body,
    color: colors.textMuted,
    marginBottom: spacing.lg,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
    ...shadow.card,
  },
  optionPressed: {
    opacity: 0.85,
  },
  optionIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    marginRight: spacing.sm + 2,
  },
  optionBody: {
    flex: 1,
  },
  optionLabel: {
    ...typography.bodyBold,
    color: colors.text,
  },
  optionNote: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 2,
  },
});
