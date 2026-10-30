import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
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

/// Guards every `value ? ... : ...` branch below against a truthy-but-
/// invalid Date (e.g. `new Date("")`/`new Date(NaN)`) — plain `!value`
/// only catches `null`, so an invalid-but-non-null Date previously fell
/// through to formatDDMMYYYY and rendered a garbled "NaN"-based string
/// (reported: a child with no birth date on file showing garbage instead
/// of the DD/MM/YYYY placeholder).
function isValidDate(date: Date | null): date is Date {
  return date !== null && !Number.isNaN(date.getTime());
}

function formatDDMMYYYY(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

function digitsToDisplay(digits: string): string {
  const day = digits.slice(0, 2);
  const month = digits.slice(2, 4);
  const year = digits.slice(4, 8);
  return [day, month, year].filter(Boolean).join("/");
}

type ParseDigitsResult = { ok: true; date: Date } | { ok: false; reason: "invalid" | "future" };

/// Parses an 8-digit DD/MM/YYYY buffer into a real, non-future Date —
/// distinguishes *why* it failed (a plain impossible date, like 55/55/2022,
/// vs. a real but future date) so the caller can show the right message
/// instead of a combined "invalid, not in the future" string that's wrong
/// for either failure on its own (reported: 55/55/2022 — not a future date
/// at all — showed "...not in the future").
function parseDigits(digits: string): ParseDigitsResult {
  const day = Number(digits.slice(0, 2));
  const month = Number(digits.slice(2, 4));
  const year = Number(digits.slice(4, 8));
  const date = new Date(year, month - 1, day);
  // Reject overflowed values (e.g. 31/02/2020 rolling into March) — a valid
  // calendar date round-trips back to the same day/month/year.
  const roundTrips = date.getDate() === day && date.getMonth() === month - 1 && date.getFullYear() === year;
  if (!roundTrips) return { ok: false, reason: "invalid" };
  if (date.getTime() > Date.now()) return { ok: false, reason: "future" };
  return { ok: true, date };
}

/// Date-of-birth field for Add Child — a directly-typeable DD/MM/YYYY text
/// input (per explicit feedback: manual entry, not calendar-only) plus a
/// calendar icon that still opens the native date picker for tap-to-pick.
/// Both paths write to the same `value`/`onChange` so they stay in sync.
export function DateOfBirthField({ label, value, onChange, error, visible, onRequestOpen, onRequestClose }: DateOfBirthFieldProps) {
  const [digits, setDigits] = useState(isValidDate(value) ? formatDDMMYYYY(value).replace(/\//g, "") : "");
  const [typedError, setTypedError] = useState<string | undefined>();

  // Keep the typed buffer in sync when the picker (not typing) changes value.
  useEffect(() => {
    setDigits(isValidDate(value) ? formatDDMMYYYY(value).replace(/\//g, "") : "");
    setTypedError(undefined);
  }, [value]);

  function handleTextChange(text: string) {
    const nextDigits = text.replace(/\D/g, "").slice(0, 8);
    setDigits(nextDigits);
    if (nextDigits.length < 8) {
      setTypedError(undefined);
      return;
    }
    const result = parseDigits(nextDigits);
    if (!result.ok) {
      setTypedError(result.reason === "future" ? "Date of birth cannot be in the future." : "Enter a valid date.");
      return;
    }
    setTypedError(undefined);
    onChange(result.date);
  }

  // "spinner" (day/month/year wheels, both platforms) stays embedded and
  // streams onChange continuously as any wheel turns — same on iOS and
  // Android — rather than firing once on a dialog's own OK/Cancel, so there
  // is no platform branch here, just a single explicit "Done" button below
  // to close it (see the per-explicit-feedback rationale on the render
  // side: a calendar-grid display makes picking a year far in the past,
  // like a birth year, a tedious month-by-month swipe, and tapping its
  // month/year header to fast-forward only ever lands back on month/year —
  // a day still has to be tapped separately. Spinner wheels pick day, month
  // and year together in one motion).
  function handlePickerChange(_event: DateTimePickerEvent, selected?: Date) {
    if (selected) onChange(selected);
  }

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.field, !!(error ?? typedError) && styles.fieldError]}>
        <TextInput
          style={styles.input}
          value={digitsToDisplay(digits)}
          onChangeText={handleTextChange}
          placeholder="DD/MM/YYYY"
          placeholderTextColor={colors.textMuted}
          keyboardType="number-pad"
          maxLength={10}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open calendar for ${label}`}
          onPress={onRequestOpen}
          hitSlop={8}
          style={styles.iconButton}
        >
          <Ionicons name="calendar-outline" size={22} color={colors.primary} />
        </Pressable>
      </View>
      {(error ?? typedError) ? <Text style={styles.errorText}>{error ?? typedError}</Text> : null}

      {visible ? (
        <>
          <DateTimePicker
            value={isValidDate(value) ? value : new Date()}
            mode="date"
            display="spinner"
            maximumDate={new Date()}
            onChange={handlePickerChange}
          />
          <Pressable style={styles.doneButton} onPress={onRequestClose} accessibilityRole="button">
            <Text style={styles.doneLabel}>Done</Text>
          </Pressable>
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
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: spacing.sm + 4,
    paddingHorizontal: spacing.md,
    minHeight: 50,
  },
  fieldError: {
    borderColor: colors.danger,
  },
  input: {
    ...typography.body,
    color: colors.text,
    flex: 1,
    padding: 0,
  },
  iconButton: {
    paddingLeft: spacing.sm,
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
