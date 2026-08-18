import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors } from "./theme";

const PALETTE = ["#2E7D32", "#0D9488", "#2563EB", "#7C3AED", "#DB2777", "#EA580C", "#CA8A04"];

function colorForName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

export interface AvatarProps {
  name: string;
  size?: number;
}

/// Deterministic colored-initials avatar (no photo upload in this MVP) —
/// same name always renders the same color, so a child/parent is visually
/// recognizable across screens without needing an image.
export function Avatar({ name, size = 44 }: AvatarProps) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
  const background = colorForName(name || "?");
  return (
    <View style={[styles.circle, { width: size, height: size, borderRadius: size / 2, backgroundColor: background }]}>
      <Text style={[styles.initials, { fontSize: size * 0.4 }]}>{initials || "?"}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    alignItems: "center",
    justifyContent: "center",
  },
  initials: {
    color: colors.textInverse,
    fontWeight: "700",
  },
});
