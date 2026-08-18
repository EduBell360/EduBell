import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, spacing, typography } from "@edubell/ui";
import { useDrawer } from "../store/drawer-context";

export interface ScreenHeaderProps {
  title: string;
  mode?: "menu" | "back";
  trailing?: React.ReactNode;
}

/// Every (app)-group screen renders its own header via this component
/// rather than the native Stack header (app/(app)/_layout.tsx sets
/// headerShown: false) — gives full control over the hamburger-vs-back
/// affordance without restructuring routes into per-section Stack groups.
export function ScreenHeader({ title, mode = "back", trailing }: ScreenHeaderProps) {
  const insets = useSafeAreaInsets();
  const { open } = useDrawer();

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.sm }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={mode === "menu" ? "Open menu" : "Go back"}
        onPress={mode === "menu" ? open : () => router.back()}
        hitSlop={12}
        style={styles.iconButton}
      >
        <Ionicons name={mode === "menu" ? "menu" : "chevron-back"} size={24} color={colors.text} />
      </Pressable>
      <Text style={styles.title} numberOfLines={1}>
        {title}
      </Text>
      <View style={styles.trailingSlot}>{trailing}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.sm,
    backgroundColor: colors.background,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  iconButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    ...typography.heading,
    color: colors.text,
    flex: 1,
    textAlign: "center",
  },
  trailingSlot: {
    width: 40,
    alignItems: "flex-end",
    justifyContent: "center",
  },
});
