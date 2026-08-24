import { useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import DateTimePicker, { type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { colors, radius, spacing, typography } from "@edubell/ui";

export interface DateOfBirthFieldProps {
  label: string;
  value: Date | null;
  onChange: (date: Date) => void;
  error?: string;
}

function formatDDMMYYYY(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

/// Date-of-birth picker for Add Child — the one field in the app where a
/// real native date picker earns its dependency (spec-scoped; the
/// event start/deadline fields elsewhere stay plain "YYYY-MM-DD[ HH:mm]"
/// text per EventForm's documented convention, since those need a time
/// component this control doesn't). Displays DD/MM/YYYY; the caller
/// converts the underlying Date to an ISO "YYYY-MM-DD" string when
/// submitting (CreateChildDto's @IsDateString accepts either shape).
export function DateOfBirthField({ label, value, onChange, error }: DateOfBirthFieldProps) {
  const [showPicker, setShowPicker] = useState(false);

  function handleChange(event: DateTimePickerEvent, selected?: Date) {
    if (Platform.OS === "android") {
      // Android's picker is a native modal dialog that closes itself —
      // "dismissed" means the user cancelled, "set" means they confirmed.
      setShowPicker(false);
      if (event.type === "set" && selected) onChange(selected);
      return;
    }
    // iOS renders the spinner inline; it stays open until "Done" below.
    if (selected) onChange(selected);
  }

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${value ? formatDDMMYYYY(value) : "not set"}`}
        onPress={() => setShowPicker(true)}
        style={[styles.field, !!error && styles.fieldError]}
      >
        <Text style={value ? styles.value : styles.placeholder}>{value ? formatDDMMYYYY(value) : "DD/MM/YYYY"}</Text>
      </Pressable>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      {showPicker ? (
        <>
          <DateTimePicker
            value={value ?? new Date()}
            mode="date"
            display={Platform.OS === "ios" ? "spinner" : "default"}
            maximumDate={new Date()}
            onChange={handleChange}
          />
          {Platform.OS === "ios" ? (
            <Pressable style={styles.doneButton} onPress={() => setShowPicker(false)} accessibilityRole="button">
              <Text style={styles.doneLabel}>Done</Text>
            </Pressable>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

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
  field: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: spacing.sm + 4,
    paddingHorizontal: spacing.md,
    minHeight: 50,
    justifyContent: "center",
  },
  fieldError: {
    borderColor: colors.danger,
  },
  value: {
    ...typography.body,
    color: colors.text,
  },
  placeholder: {
    ...typography.body,
    color: colors.textMuted,
  },
  errorText: {
    ...typography.caption,
    color: colors.danger,
    marginTop: spacing.xs,
  },
  doneButton: {
    alignSelf: "flex-end",
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  doneLabel: {
    ...typography.bodyBold,
    color: colors.primary,
  },
});
