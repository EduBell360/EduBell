import { useRef, useState } from "react";
import { Keyboard, ScrollView, StyleSheet, Text, type TextInputInstance, View } from "react-native";
import { Button, ChipSelect, TextField, colors, spacing, typography, type ChipOption } from "@edubell/ui";
import type { Child } from "@edubell/shared-types";
import { EventDateTimeField } from "./EventDateTimeField";
import { MANUAL_EVENT_CATEGORY_OPTIONS } from "../utils/event-type-labels";

/// Parses an initial ISO date/time string into a real Date, or null — never
/// a truthy-but-invalid Date (same reference pattern as Edit Child's
/// parseDateOfBirth). The sole caller (events [id]/edit.tsx) already
/// pre-sanitizes via formatForDisplay before this ever sees it, but this
/// guards the component itself rather than relying on every future caller
/// doing the same.
function parseInitialDateTime(value: string | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export interface EventFormValues {
  childId: string;
  title: string;
  eventType: string;
  startDateTime: string;
  deadline: string;
  description: string;
  location: string;
}

interface EventFormProps {
  children: Child[];
  initialValues?: Partial<EventFormValues>;
  submitLabel: string;
  submitting: boolean;
  error?: string;
  onSubmit: (values: EventFormValues) => void;
  /// Defaults to the constrained manual-entry set (Business Rule 9). Editing
  /// an existing event (Edit Event screen, Part 23's review flow) passes
  /// ALL_EVENT_CATEGORY_OPTIONS instead, since an AI-created event may
  /// already be in an extraction-only category (e.g. HOMEWORK).
  categoryOptions?: ChipOption[];
  /// True (default) wraps the fields in their own ScrollView — correct when
  /// this form is the screen's only content (Edit Event). Add Event embeds
  /// this form below its upload buttons/OR divider inside one page-level
  /// ScrollView, so it passes false to avoid nesting two vertical
  /// ScrollViews (which fight over scroll gestures).
  scrollable?: boolean;
}

/// Shared by "Add Event" and "Edit Event" (Part 14) — the constrained
/// category picker (Business Rule 9) is the one thing that must never drift
/// between create and edit, so it lives here once. Start date/time and
/// deadline use the real EventDateTimeField picker (bug report: "cannot
/// open datepicker" — these were plain "YYYY-MM-DD HH:mm" text entry
/// before, a stale simplification that predated DateOfBirthField's picker
/// for Add Child). Internally these are Date state; the values object this
/// form emits still carries plain ISO strings (or "" when unset), so
/// add.tsx/edit.tsx's existing parseLocalDateTimeInput-based submit logic
/// needed no changes.
export function EventForm({
  children,
  initialValues,
  submitLabel,
  submitting,
  error,
  onSubmit,
  categoryOptions = MANUAL_EVENT_CATEGORY_OPTIONS,
  scrollable = true,
}: EventFormProps) {
  const [childId, setChildId] = useState(initialValues?.childId ?? children[0]?.id ?? "");
  const [title, setTitle] = useState(initialValues?.title ?? "");
  const [eventType, setEventType] = useState(initialValues?.eventType ?? "");
  const [startDate, setStartDate] = useState<Date | null>(parseInitialDateTime(initialValues?.startDateTime));
  const [deadlineDate, setDeadlineDate] = useState<Date | null>(parseInitialDateTime(initialValues?.deadline));
  const [description, setDescription] = useState(initialValues?.description ?? "");
  const [location, setLocation] = useState(initialValues?.location ?? "");
  const [validationError, setValidationError] = useState<string | undefined>();
  // Only one of the two date pickers is open at a time.
  const [openDateField, setOpenDateField] = useState<"start" | "deadline" | null>(null);

  // Title's "next" jumps straight to Description, skipping the ChipSelect/
  // date-picker controls in between (neither is a TextInput the keyboard's
  // "next" chain can reach). Description is multiline, so its own return
  // key stays default (inserts a newline rather than chaining onward) —
  // Location, the last text field, is reached by tapping it manually.
  const descriptionRef = useRef<TextInputInstance>(null);

  function handleSubmit() {
    if (!childId) {
      setValidationError("Add a child before creating an event.");
      return;
    }
    if (!title.trim()) {
      setValidationError("Title is required.");
      return;
    }
    if (!eventType) {
      setValidationError("Choose a category.");
      return;
    }
    setValidationError(undefined);
    onSubmit({
      childId,
      title: title.trim(),
      eventType,
      startDateTime: startDate ? startDate.toISOString() : "",
      deadline: deadlineDate ? deadlineDate.toISOString() : "",
      description,
      location,
    });
  }

  const Container = scrollable ? ScrollView : View;
  const containerProps = scrollable
    ? { contentContainerStyle: styles.scrollContainer }
    : { style: styles.embeddedContainer };

  return (
    <Container {...containerProps}>
      <ChipSelect
        label="Child"
        options={children.map((c) => ({ value: c.id, label: c.firstName }))}
        value={childId || null}
        onChange={setChildId}
      />
      <TextField
        label="Title"
        value={title}
        onChangeText={setTitle}
        placeholder="Mathematics Examination"
        returnKeyType="next"
        onSubmitEditing={() => descriptionRef.current?.focus()}
        blurOnSubmit={false}
      />
      <ChipSelect label="Category" options={categoryOptions} value={eventType || null} onChange={setEventType} />
      <EventDateTimeField
        label="Start date/time (optional)"
        value={startDate}
        onChange={setStartDate}
        visible={openDateField === "start"}
        onRequestOpen={() => setOpenDateField("start")}
        onRequestClose={() => setOpenDateField(null)}
      />
      <EventDateTimeField
        label="Deadline (optional)"
        value={deadlineDate}
        onChange={setDeadlineDate}
        visible={openDateField === "deadline"}
        onRequestOpen={() => setOpenDateField("deadline")}
        onRequestClose={() => setOpenDateField(null)}
      />
      <TextField
        ref={descriptionRef}
        label="Description (optional)"
        value={description}
        onChangeText={setDescription}
        placeholder="Chapters: Fractions, Decimals and Geometry"
        multiline
      />
      <TextField
        label="Location (optional)"
        value={location}
        onChangeText={setLocation}
        placeholder="Room 4"
        returnKeyType="done"
        onSubmitEditing={() => Keyboard.dismiss()}
      />

      {(validationError ?? error) ? <Text style={styles.error}>{validationError ?? error}</Text> : null}
      <Button label={submitLabel} onPress={handleSubmit} loading={submitting} />
    </Container>
  );
}

const styles = StyleSheet.create({
  scrollContainer: {
    padding: spacing.lg,
  },
  /// No horizontal/vertical padding here — used only when embedded inside
  /// Add Event's own page-level ScrollView, which already provides it.
  embeddedContainer: {},
  error: {
    ...typography.caption,
    color: colors.danger,
    marginBottom: spacing.sm,
  },
});
