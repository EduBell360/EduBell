import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import DateTimePicker, { type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { colors, radius, spacing, typography } from "@edubell/ui";

export interface DateOfBirthFieldProps {
  label: string;
  value: Date | null;
  onChange: (date: Date) => void;
  error?: string;
  /// Controlled visibility, rather than internal state, so a preceding
  /// TextField's keyboard "next"/"done" action can open this picker
  /// directly (Add Child chains focus across all its fields, ending here —
  /// this field has no TextInput of its own for the keyboard to land on).
  visible: boolean;
  onRequestOpen: () => void;
  onRequestClose: () => void;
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
/// Uses the month-grid calendar display ("inline" on iOS, "calendar" on
/// Android) rather than a scrolling wheel/spinner, per explicit feedback.
export function DateOfBirthField({ label, value, onChange, error, visible, onRequestOpen, onRequestClose }: DateOfBirthFieldProps) {
  function handleChange(event: DateTimePickerEvent, selected?: Date) {
    if (Platform.OS === "android") {
      // Android's "calendar" display is a native modal dialog that closes
      // itself — "dismissed" means the user cancelled, "set" means confirmed.
      onRequestClose();
      if (event.type === "set" && selected) onChange(selected);
      return;
    }
    // iOS's "inline" display stays open (embedded, not a popup) until "Done".
    if (selected) onChange(selected);
  }

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${value ? formatDDMMYYYY(value) : "not set"}`}
        onPress={onRequestOpen}
        style={[styles.field, !!error && styles.fieldError]}
      >
        <Text style={value ? styles.value : styles.placeholder}>{value ? formatDDMMYYYY(value) : "DD/MM/YYYY"}</Text>
      </Pressable>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      {visible ? (
        <>
          <DateTimePicker
            value={value ?? new Date()}
            mode="date"
            display={Platform.OS === "ios" ? "inline" : "calendar"}
            maximumDate={new Date()}
            onChange={handleChange}
          />
          {Platform.OS === "ios" ? (
            <Pressable style={styles.doneButton} onPress={onRequestClose} accessibilityRole="button">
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
