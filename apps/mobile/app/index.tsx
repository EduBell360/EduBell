import { StyleSheet, Text, View } from "react-native";
import { colors, typography } from "@edubell/ui";

/// Splash screen (spec §39, screen 1). Uses the brand's warm-yellow
/// background (matching the EduBell logo) — see assets/icon.png /
/// assets/splash-icon.png once the logo asset is dropped in. Part 11 adds
/// the real auth-state check and redirect to (auth)/login or (app)/dashboard.
export default function SplashScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>EduBell</Text>
      <Text style={styles.note}>Loading…</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.brandBackground,
  },
  title: {
    ...typography.title,
    fontSize: 32,
    color: colors.primary,
  },
  note: {
    ...typography.body,
    color: colors.text,
    marginTop: 8,
  },
});
