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
  /// Overrides the title's text color (default colors.text) — used by the
  /// Monthly View page to match its mint-header reference design without
  /// affecting any other screen's header.
  titleColor?: string;
  /// Overrides the header bar's own background (default colors.background)
  /// — needed because the container paints an opaque fill, so a screen
  /// that wraps ScreenHeader in a colored band (e.g. Monthly View's mint
  /// header) would otherwise have that color covered up.
  backgroundColor?: string;
  /// Overrides the default router.back() for mode="back" screens. Needed
  /// for screens reachable by pushing across the (tabs) navigator boundary
  /// (e.g. Event Details from Calendar/List/History) — router.back() isn't
  /// reliable there (see events/[id]/index.tsx's doc comment), so those
  /// callers pass an explicit destination instead of relying on pop-history.
  onBack?: () => void;
  /// Default "left" (every screen) — the title sits flush against the menu
  /// icon instead of centered in the bar. "center" is kept as an opt-in for
  /// a screen with a deliberate reason to differ.
  titleAlign?: "center" | "left";
}

/// Every (app)-group screen renders its own header via this component
/// rather than the native Stack header (app/(app)/_layout.tsx sets
/// headerShown: false) — gives full control over the hamburger-vs-back
/// affordance without restructuring routes into per-section Stack groups.
export function ScreenHeader({
  title,
  mode = "back",
  trailing,
  onBack,
  titleColor,
  backgroundColor,
  titleAlign = "left",
}: ScreenHeaderProps) {
  const insets = useSafeAreaInsets();
  const { open } = useDrawer();

  function handleBackPress() {
    if (onBack) {
      onBack();
      return;
    }
    router.back();
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.sm }, backgroundColor ? { backgroundColor } : undefined]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={mode === "menu" ? "Open menu" : "Go back"}
        onPress={mode === "menu" ? open : handleBackPress}
        hitSlop={12}
        style={styles.iconButton}
      >
        <Ionicons name={mode === "menu" ? "menu" : "chevron-back"} size={24} color={colors.text} />
      </Pressable>
      <Text
        style={[styles.title, titleAlign === "left" && styles.titleLeft, titleColor ? { color: titleColor } : undefined]}
        numberOfLines={1}
      >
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
  titleLeft: {
    textAlign: "left",
    marginLeft: spacing.xs,
  },
  trailingSlot: {
    minWidth: 40,
    alignItems: "flex-end",
    justifyContent: "center",
  },
});
