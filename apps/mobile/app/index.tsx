import { useEffect } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, typography } from "@edubell/ui";
import { useAuth } from "../src/store/auth-context";

/// Splash screen (spec §39, screen 1). Redirects as soon as AuthProvider
/// resolves whether a session already exists — "loading" briefly shows this
/// screen, then either (auth)/login or (app)/(tabs)/list replaces it (never
/// pushes, so the back button can't return here). List View is the landing
/// tab per the navigation redesign — the old standalone dashboard screen is
/// retired.
export default function SplashScreen() {
  const { status } = useAuth();

  useEffect(() => {
    if (status === "authenticated") {
      router.replace("/(app)/(tabs)/list");
    } else if (status === "unauthenticated") {
      router.replace("/(auth)/login");
    }
  }, [status]);

  return (
    <View style={styles.container}>
      <View style={styles.brandMark}>
        <Ionicons name="school" size={38} color={colors.primaryText} />
      </View>
      <Text style={styles.title}>EduBell</Text>
      <ActivityIndicator color={colors.primaryDark} style={styles.spinner} />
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
  brandMark: {
    width: 72,
    height: 72,
    borderRadius: radius.xl,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  title: {
    ...typography.title,
    fontSize: 32,
    color: colors.primaryDark,
  },
  spinner: {
    marginTop: 20,
  },
});
