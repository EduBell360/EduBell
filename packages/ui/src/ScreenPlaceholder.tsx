import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, spacing, typography } from "./theme";

export interface ScreenPlaceholderProps {
  title: string;
  note?: string;
}

/// Used by mobile screen stubs not yet wired to a real API (see
/// apps/mobile/app) until their real UI lands later in the roadmap.
export function ScreenPlaceholder({ title, note }: ScreenPlaceholderProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>{title}</Text>
      {note ? <Text style={styles.note}>{note}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.background,
    padding: spacing.lg,
  },
  title: {
    ...typography.title,
    color: colors.text,
    textAlign: "center",
  },
  note: {
    ...typography.body,
    color: colors.textMuted,
    marginTop: spacing.sm,
    textAlign: "center",
  },
});
