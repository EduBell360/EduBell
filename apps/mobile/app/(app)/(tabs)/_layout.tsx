import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "@edubell/ui";

/// The bottom tab bar (spec wireframe: "Footer strip which has 4 options").
/// Uses expo-router's built-in Tabs — confirmed present in the installed
/// expo-router@3.5.23, no hand-rolled tab bar needed. Each screen still
/// renders its own ScreenHeader (headerShown: false here, same convention
/// as the parent Stack in (app)/_layout.tsx) so the hamburger menu keeps
/// working identically across every tab. Route/file names (list, monthly)
/// intentionally don't match their tab titles (Home, Calendar) — renaming
/// the files would mean updating the ~10 places that hardcode
/// "/(app)/(tabs)/list" as the post-login landing route for zero
/// user-visible benefit, since the route segment itself is never shown.
// RN 0.88 widened the tab bar's tabBarIcon `color` type to
// ColorValue | number | undefined (ColorValue itself allows null), none of
// which Ionicons' `color` prop (string | NativeColorValue | undefined)
// accepts directly — React Navigation always actually passes a plain hex
// string here at runtime, so the typeof-narrowing below is type-only.
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
      }}
    >
      <Tabs.Screen
        name="list"
        options={{
          title: "Home",
          // Filled glyph while focused (same active/inactive icon-swap
          // convention as ViewModeToggle elsewhere in this app) — the tint
          // color alone was too subtle a cue that Home stayed the active
          // tab, per explicit feedback.
          tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? "home" : "home-outline"} size={size} color={typeof color === "string" ? color : undefined} />,
        }}
      />
      <Tabs.Screen
        name="inbox"
        options={{
          title: "Inbox",
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? "file-tray" : "file-tray-outline"} size={size} color={typeof color === "string" ? color : undefined} />
          ),
        }}
      />
      <Tabs.Screen
        name="monthly"
        options={{
          title: "Calendar",
          // Pie, Calendar grid, and Timeline all merged onto one page
          // (in-page ViewModeToggle) — this generic calendar glyph
          // represents all three, not just the grid.
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? "calendar" : "calendar-outline"} size={size} color={typeof color === "string" ? color : undefined} />
          ),
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: "History",
          tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? "time" : "time-outline"} size={size} color={typeof color === "string" ? color : undefined} />,
        }}
      />
    </Tabs>
  );
}
