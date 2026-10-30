import React, { useEffect, useRef } from "react";
import { Animated, Dimensions, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, radius, spacing, typography } from "@edubell/ui";
import { useAuth } from "../store/auth-context";
import { useDrawer } from "../store/drawer-context";

const DRAWER_WIDTH = Math.min(300, Dimensions.get("window").width * 0.82);

interface NavItem {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  path: string;
}

/// Redesigned per the user's explicit navigation instructions: Home /
/// Profile & Child Management / Add Event / Notifications / Settings /
/// Contact Us, with Logout kept as its own separate row below (unchanged)
/// rather than another item here.
const NAV_ITEMS: NavItem[] = [
  { label: "Home", icon: "home-outline", path: "/(app)/(tabs)/list" },
  { label: "Profile & Child Management", icon: "person-circle-outline", path: "/(app)/profile" },
  { label: "Add Event", icon: "add-circle-outline", path: "/(app)/events/add" },
  { label: "Notifications", icon: "notifications-outline", path: "/(app)/notifications/preferences" },
  { label: "Settings", icon: "settings-outline", path: "/(app)/settings" },
  { label: "Contact Us", icon: "help-circle-outline", path: "/(app)/contact-us" },
];

/// Custom slide-in side menu built on a plain Animated.Value rather than
/// @react-navigation/drawer — avoids pulling react-native-reanimated /
/// react-native-gesture-handler (and the reanimated Babel plugin) into a
/// Metro/pnpm setup that's already proven fragile in this monorepo (see
/// CLAUDE.md's watchFolders/symlinks notes). Opened via the menu button in
/// ScreenHeader on every drawer-destination screen.
export function AppDrawer() {
  const { isOpen, close } = useDrawer();
  const { logout } = useAuth();
  const insets = useSafeAreaInsets();
  const translateX = useRef(new Animated.Value(-DRAWER_WIDTH)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(translateX, {
        toValue: isOpen ? 0 : -DRAWER_WIDTH,
        duration: 220,
        useNativeDriver: true,
      }),
      Animated.timing(backdropOpacity, {
        toValue: isOpen ? 1 : 0,
        duration: 220,
        useNativeDriver: true,
      }),
    ]).start();
  }, [isOpen, translateX, backdropOpacity]);

  function navigate(path: string) {
    close();
    router.push(path);
  }

  async function handleLogout() {
    close();
    await logout();
    router.replace("/(auth)/login");
  }

  return (
    <>
      <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]} pointerEvents={isOpen ? "auto" : "none"}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close menu" />
      </Animated.View>
      <Animated.View
        style={[styles.drawer, { width: DRAWER_WIDTH, paddingTop: insets.top + spacing.lg, transform: [{ translateX }] }]}
      >
        <View style={styles.brandRow}>
          <Image source={require("../../assets/icon.png")} style={styles.brandMark} />
          <Text style={styles.brandLabel}>EduBell 360</Text>
        </View>

        <ScrollView contentContainerStyle={styles.items}>
          {NAV_ITEMS.map((item) => (
            <Pressable key={item.path} style={styles.item} onPress={() => navigate(item.path)}>
              <Ionicons name={item.icon} size={20} color={colors.text} style={styles.itemIcon} />
              <Text style={styles.itemLabel}>{item.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <Pressable style={[styles.logout, { paddingBottom: insets.bottom + spacing.md }]} onPress={handleLogout}>
          <Ionicons name="log-out-outline" size={20} color={colors.danger} style={styles.itemIcon} />
          <Text style={styles.logoutLabel}>Log out</Text>
        </Pressable>
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.overlay,
    zIndex: 10,
  },
  drawer: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.surface,
    zIndex: 20,
    shadowColor: "#000",
    shadowOffset: { width: 2, height: 0 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 12,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.lg,
  },
  brandMark: {
    width: 40,
    height: 40,
    marginRight: spacing.sm,
  },
  brandLabel: {
    ...typography.title,
    color: colors.text,
  },
  items: {
    paddingHorizontal: spacing.sm,
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.sm + 2,
    borderRadius: radius.md,
  },
  itemIcon: {
    marginRight: spacing.sm + 2,
  },
  itemLabel: {
    ...typography.body,
    color: colors.text,
  },
  logout: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  logoutLabel: {
    ...typography.bodyBold,
    color: colors.danger,
  },
});
