import React, { forwardRef, useState } from "react";
import { StyleSheet, Text, TextInput, type TextInputInstance, type TextInputProps, View } from "react-native";
import { colors, radius, spacing, typography } from "./theme";

export interface TextFieldProps extends TextInputProps {
  label: string;
  error?: string;
}

/// Shared text-input primitive — see Button.tsx for the same scoping note.
/// Forwards its ref to the underlying TextInput so a form can chain
/// keyboard "next" focus across fields (see apps/mobile's Add Child screen,
/// which also uses this to hand off from the keyboard to a following
/// non-TextInput control). Ref type is TextInputInstance, not TextInput —
/// RN 0.88's generated types split the component type (TextInput, used for
/// JSX) from the imperative ref-instance type (TextInputInstance, which
/// actually has .focus()/.blur(), inherited from ReactNativeElement). The
/// explicit return-type annotation below is required under RN 0.88's types
/// (tsc otherwise refuses to emit a declaration file: the inferred type
/// references an internal, non-portable react-native type path).
export const TextField: React.ForwardRefExoticComponent<TextFieldProps & React.RefAttributes<TextInputInstance>> = forwardRef<
  TextInputInstance,
  TextFieldProps
>(function TextField(
  { label, error, style, onFocus, onBlur, ...inputProps },
  ref,
) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        ref={ref}
        style={[styles.input, focused && styles.inputFocused, !!error && styles.inputError, style]}
        placeholderTextColor={colors.textMuted}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        {...inputProps}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    marginBottom: spacing.md,
  },
  label: {
    ...typography.overline,
    color: colors.textMuted,
    marginBottom: spacing.xs,
    textTransform: "uppercase",
  },
  input: {
    ...typography.body,
    color: colors.text,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: spacing.sm + 4,
    paddingHorizontal: spacing.md,
    minHeight: 50,
  },
  inputFocused: {
    borderColor: colors.primary,
  },
  inputError: {
    borderColor: colors.danger,
  },
  error: {
    ...typography.caption,
    color: colors.danger,
    marginTop: spacing.xs,
  },
});
