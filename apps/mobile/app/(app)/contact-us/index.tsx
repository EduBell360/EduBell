import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, typography } from "@edubell/ui";
import { ScreenHeader } from "../../../src/components/ScreenHeader";

/// Contact Us (new drawer item) — plain static text per explicit
/// instruction, no form/link handling here; the parent reads the URL and
/// visits it themselves.
export default function ContactUsScreen() {
  return (
    <View style={styles.screen}>
      <ScreenHeader title="Contact Us" mode="menu" />
      <View style={styles.container}>
        <Ionicons name="chatbubbles-outline" size={40} color={colors.primary} style={styles.icon} />
        <Text style={styles.message}>
          Please visit edubell360.com and click support to provide us details and our team will get back to you
          shortly.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    flex: 1,
    alignItems: "center",
    padding: spacing.lg,
    paddingTop: spacing.xl,
  },
  icon: {
    marginBottom: spacing.md,
  },
  message: {
    ...typography.body,
    color: colors.text,
    textAlign: "center",
    lineHeight: 22,
  },
});
