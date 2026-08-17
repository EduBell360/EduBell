import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { colors, typography } from "@edubell/ui";
import { useAuth } from "../src/store/auth-context";

/// Splash screen (spec §39, screen 1). Redirects as soon as AuthProvider
/// resolves whether a session already exists — "loading" briefly shows this
/// screen, then either (auth)/login or (app)/dashboard replaces it (never
/// pushes, so the back button can't return here).
export default function SplashScreen() {
  const { status } = useAuth();

  useEffect(() => {
    if (status === "authenticated") {
      router.replace("/(app)/dashboard");
    } else if (status === "unauthenticated") {
      router.replace("/(auth)/login");
    }
  }, [status]);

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
