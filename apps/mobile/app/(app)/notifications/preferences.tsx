import { StyleSheet, View } from "react-native";
import { ScreenPlaceholder, colors } from "@edubell/ui";
import { ScreenHeader } from "../../../src/components/ScreenHeader";

/// Notification Preferences (spec §39, §43, screen 14). Wired to
/// /api/v1/preferences in Part 25.
export default function NotificationPreferencesScreen() {
  return (
    <View style={styles.screen}>
      <ScreenHeader title="Notifications" mode="menu" />
      <ScreenPlaceholder title="Notification Preferences" note="Push/WhatsApp toggles — wired in Part 25." />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
});
