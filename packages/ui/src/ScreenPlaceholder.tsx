import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, spacing, typography } from "./theme";

export interface ScreenPlaceholderProps {
  title: string;
  note?: string;
}

/// Used by every Part-1 mobile screen stub (see apps/mobile/app) until its real
/// UI is built in the mobile parts of the roadmap (Parts 11-14, 16, 23, 25).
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
