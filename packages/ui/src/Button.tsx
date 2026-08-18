import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";
import { colors, radius, shadow, spacing, typography } from "./theme";

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "danger" | "ghost";
  disabled?: boolean;
  loading?: boolean;
}

const SPINNER_COLOR: Record<NonNullable<ButtonProps["variant"]>, string> = {
  primary: colors.primaryText,
  secondary: colors.primary,
  danger: colors.danger,
  ghost: colors.primary,
};

/// Shared action primitive — expand variants only as real screens need
/// them. Not a full design system.
export function Button({ label, onPress, variant = "primary", disabled = false, loading = false }: ButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading }}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.base,
        styles[variant],
        (disabled || loading) && styles.disabled,
        pressed && !disabled && !loading && styles.pressed,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={SPINNER_COLOR[variant]} />
      ) : (
        <Text style={[styles.label, styles[labelStyleKey(variant)]]}>{label}</Text>
      )}
    </Pressable>
  );
}

function labelStyleKey(variant: NonNullable<ButtonProps["variant"]>): "primaryLabel" | "secondaryLabel" | "dangerLabel" | "ghostLabel" {
  return `${variant}Label` as const;
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.md,
    paddingVertical: spacing.md - 2,
    paddingHorizontal: spacing.lg,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 50,
  },
  primary: {
    backgroundColor: colors.primary,
    ...shadow.card,
  },
  secondary: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  danger: {
    backgroundColor: colors.dangerLight,
  },
  ghost: {
    backgroundColor: "transparent",
    minHeight: 40,
    paddingVertical: spacing.xs,
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.8,
  },
  label: {
    ...typography.bodyBold,
  },
  primaryLabel: {
    color: colors.primaryText,
  },
  secondaryLabel: {
    color: colors.text,
  },
  dangerLabel: {
    color: colors.danger,
  },
  ghostLabel: {
    color: colors.primary,
  },
});
