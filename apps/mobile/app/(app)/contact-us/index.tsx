import { Linking, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, typography } from "@edubell/ui";
import { ScreenHeader } from "../../../src/components/ScreenHeader";

const SUPPORT_URL = "http://edubell360.com";

/// Contact Us (new drawer item) — plain static text per explicit
/// instruction, aside from the domain itself being a tappable link to
/// SUPPORT_URL.
export default function ContactUsScreen() {
  return (
    <View style={styles.screen}>
      <ScreenHeader title="Contact Us" mode="menu" />
      <View style={styles.container}>
        <Ionicons name="chatbubbles-outline" size={40} color={colors.primary} style={styles.icon} />
        <Text style={styles.message}>
          Please visit{" "}
          <Text
            style={styles.link}
            accessibilityRole="link"
            onPress={() => Linking.openURL(SUPPORT_URL)}
          >
            edubell360.com
          </Text>{" "}
          and click support to provide us details and our team will get back to you shortly.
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
  link: {
    color: colors.primary,
    fontWeight: "700",
    textDecorationLine: "underline",
  },
});
