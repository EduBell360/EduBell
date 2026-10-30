import { useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import DateTimePicker, { type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, typography } from "@edubell/ui";
import { formatForDisplay } from "../utils/datetime";

/// Guards every `value ? ... : ...` / `?? new Date()` branch below against a
/// truthy-but-invalid Date (e.g. new Date(NaN)) — same pattern as
/// DateOfBirthField's isValidDate. Without it, value.toISOString() on an
/// invalid Date throws (RangeError: Invalid time value), crashing this
/// field's render outright rather than just showing garbled text.
function isValidDate(date: Date | null): date is Date {
  return date !== null && !Number.isNaN(date.getTime());
}

export interface EventDateTimeFieldProps {
  label: string;
  value: Date | null;
  onChange: (date: Date | null) => void;
  /// Controlled visibility (same convention as DateOfBirthField), so only
  /// one of Add/Edit Event's two date fields has its picker open at a time.
  visible: boolean;
  onRequestOpen: () => void;
  onRequestClose: () => void;
}

/// Real date+time picker for Add/Edit Event's start date/time and deadline
/// fields — these were plain "YYYY-MM-DD HH:mm" text entry (a documented
/// simplification that predates DateOfBirthField's calendar picker); this
/// brings them to parity now that a real picker exists elsewhere in the app
/// and is the expected interaction.
///
/// Both platforms use "spinner" (classic day/month/year — and here, hour/
/// minute too — wheels, picked together in one motion) rather than a
/// calendar-grid display, per the same explicit feedback as
/// DateOfBirthField: a grid makes jumping to a date many months away
/// tedious, and tapping its month/year header to fast-forward only ever
/// lands back on month/year, a day still has to be tapped separately.
///
/// Unlike DateOfBirthField this needs a time component too. iOS's spinner
/// supports mode="datetime" directly (one combined set of wheels — date and
/// time together). Android's native picker doesn't combine the two in one
/// widget regardless of display mode, so this steps date -> time
/// internally: picking a date re-mounts the control (via `key`) in "time"
/// mode. "spinner" stays embedded and streams onChange continuously as any
/// wheel turns (there's no dialog with its own OK button to confirm a step),
/// so a "Next"/"Done" button below drives both advancing to the time step
/// and finally closing the picker — mirroring iOS's "Done" button exactly.
export function EventDateTimeField({ label, value, onChange, visible, onRequestOpen, onRequestClose }: EventDateTimeFieldProps) {
  const [androidStep, setAndroidStep] = useState<"date" | "time">("date");
  const [pendingDate, setPendingDate] = useState<Date | null>(null);
  const [pendingTime, setPendingTime] = useState<Date | null>(null);

  function openPicker() {
    setAndroidStep("date");
    setPendingDate(null);
    setPendingTime(null);
    onRequestOpen();
  }

  function handleAndroidChange(_event: DateTimePickerEvent, selected?: Date) {
    if (!selected) return;
    if (androidStep === "date") {
      setPendingDate(selected);
    } else {
      setPendingTime(selected);
    }
  }

  function handleAndroidAdvance() {
    if (androidStep === "date") {
      setAndroidStep("time");
      return;
    }
    const base = isValidDate(pendingDate) ? pendingDate : isValidDate(value) ? value : new Date();
    const timeSource = isValidDate(pendingTime) ? pendingTime : base;
    const combined = new Date(base.getFullYear(), base.getMonth(), base.getDate(), timeSource.getHours(), timeSource.getMinutes());
    onRequestClose();
    onChange(combined);
  }

  function handleIOSChange(_event: DateTimePickerEvent, selected?: Date) {
    if (selected) onChange(selected);
  }

  const androidPickerCandidate = androidStep === "time" ? (isValidDate(pendingTime) ? pendingTime : value) : value;
  const androidPickerValue = isValidDate(androidPickerCandidate) ? androidPickerCandidate : new Date();

  return (
    <View style={styles.container}>
      <View style={styles.labelRow}>
        <Text style={styles.label}>{label}</Text>
        {isValidDate(value) ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Clear ${label}`}
            onPress={() => onChange(null)}
            hitSlop={8}
          >
            <Text style={styles.clear}>Clear</Text>
          </Pressable>
        ) : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${isValidDate(value) ? formatForDisplay(value.toISOString()) : "not set"}`}
        onPress={openPicker}
        style={styles.field}
      >
        <Ionicons name="calendar-outline" size={18} color={colors.textMuted} style={styles.icon} />
        <Text style={isValidDate(value) ? styles.value : styles.placeholder}>
          {isValidDate(value) ? formatForDisplay(value.toISOString()) : "Tap to select date & time"}
        </Text>
      </Pressable>

      {/* Split by platform rather than computing `mode`/`display` from a
          ternary — the library types mode as a discriminated union per
          platform (Android has no "datetime"), which a runtime
          Platform.OS check can't narrow for TS at the JSX call site. */}
      {visible && Platform.OS === "ios" ? (
        <>
          <DateTimePicker value={isValidDate(value) ? value : new Date()} mode="datetime" display="spinner" onChange={handleIOSChange} />
          <Pressable style={styles.doneButton} onPress={onRequestClose} accessibilityRole="button">
            <Text style={styles.doneLabel}>Done</Text>
          </Pressable>
        </>
      ) : null}
      {visible && Platform.OS === "android" ? (
        <>
          <DateTimePicker key={androidStep} value={androidPickerValue} mode={androidStep} display="spinner" onChange={handleAndroidChange} />
          <Pressable style={styles.doneButton} onPress={handleAndroidAdvance} accessibilityRole="button">
            <Text style={styles.doneLabel}>{androidStep === "date" ? "Next" : "Done"}</Text>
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
  labelRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.xs,
  },
  label: {
    ...typography.overline,
    color: colors.textMuted,
    textTransform: "uppercase",
  },
  clear: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: "700",
  },
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: spacing.sm + 4,
    paddingHorizontal: spacing.md,
    minHeight: 50,
  },
  icon: {},
  value: {
    ...typography.body,
    color: colors.text,
  },
  placeholder: {
    ...typography.body,
    color: colors.textMuted,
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
