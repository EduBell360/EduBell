import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { radius, spacing, typography } from "./theme";

export interface BadgeProps {
  label: string;
  background: string;
  foreground: string;
}

/// Small colored pill — used for event-category tags and status labels.
export function Badge({ label, background, foreground }: BadgeProps) {
  return (
    <View style={[styles.badge, { backgroundColor: background }]}>
      <Text style={[styles.label, { color: foreground }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: "flex-start",
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xxs + 2,
  },
  label: {
    ...typography.caption,
    fontWeight: "700",
  },
});
