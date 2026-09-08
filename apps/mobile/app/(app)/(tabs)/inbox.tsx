import { StyleSheet, View } from "react-native";
import { ScreenPlaceholder, colors } from "@edubell/ui";
import { ScreenHeader } from "../../../src/components/ScreenHeader";

/// Inbox tab — placeholder for now (per explicit instruction), reserved for
/// future notification/message content.
export default function InboxScreen() {
  return (
    <View style={styles.screen}>
      <ScreenHeader title="Inbox" mode="menu" />
      <ScreenPlaceholder title="Inbox" note="Coming soon." />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
});
