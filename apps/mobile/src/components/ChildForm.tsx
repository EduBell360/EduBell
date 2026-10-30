import { useRef, useState } from "react";
import { Keyboard, StyleSheet, Text, type TextInputInstance, View } from "react-native";
import { Button, TextField, colors, spacing, typography } from "@edubell/ui";
import { DateOfBirthField } from "./DateOfBirthField";
import { GradeField } from "./GradeField";

export interface ChildFormValues {
  firstName: string;
  lastName: string;
  grade: string;
  dateOfBirth: Date;
  schoolName: string;
}

export interface ChildFormInitialValues {
  firstName?: string;
  lastName?: string;
  grade?: string;
  dateOfBirth?: Date | null;
  schoolName?: string;
}

interface ChildFormProps {
  initialValues?: ChildFormInitialValues;
  submitLabel: string;
  submitting: boolean;
  error?: string;
  onSubmit: (values: ChildFormValues) => void;
}

/// Shared by Add Child and Edit Child — the first four fields are mandatory
/// (per explicit feedback; first name used to be the only required one).
/// School name (fifth field) is plain text and optional, deliberately
/// independent of the unbuilt school search/picker (schoolId). Grade is a
/// bottom-sheet single-select (GradeField, Nursery/LKG/UKG/Grade 1-12)
/// rather than free text, and date of birth is directly typeable
/// (DateOfBirthField) with a calendar icon as an alternative — neither has
/// a TextInput the keyboard's "next" chain can reach the normal way, so the
/// chain jumps straight from last name to school name (the next real text
/// field), and school name's submit dismisses the keyboard.
export function ChildForm({ initialValues, submitLabel, submitting, error, onSubmit }: ChildFormProps) {
  const [firstName, setFirstName] = useState(initialValues?.firstName ?? "");
  const [lastName, setLastName] = useState(initialValues?.lastName ?? "");
  const [grade, setGrade] = useState(initialValues?.grade ?? "");
  const [dateOfBirth, setDateOfBirth] = useState<Date | null>(initialValues?.dateOfBirth ?? null);
  const [schoolName, setSchoolName] = useState(initialValues?.schoolName ?? "");
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [validationError, setValidationError] = useState<string | undefined>();

  const lastNameRef = useRef<TextInputInstance>(null);
  const schoolNameRef = useRef<TextInputInstance>(null);

  // !dateOfBirth alone only catches null — a truthy-but-invalid Date (e.g.
  // from a malformed stored value) would otherwise slip through as
  // "complete" and get submitted, corrupting the record with a "NaN"-based
  // ISO string on save.
  const dateOfBirthValid = dateOfBirth !== null && !Number.isNaN(dateOfBirth.getTime());
  const isComplete = Boolean(firstName.trim() && lastName.trim() && grade.trim() && dateOfBirthValid);

  function openDatePicker() {
    Keyboard.dismiss();
    setShowDatePicker(true);
  }

  function handleSubmit() {
    if (!firstName.trim()) {
      setValidationError("First name is required.");
      return;
    }
    if (!lastName.trim()) {
      setValidationError("Last name is required.");
      return;
    }
    if (!grade.trim()) {
      setValidationError("Grade is required.");
      return;
    }
    if (!dateOfBirth || Number.isNaN(dateOfBirth.getTime())) {
      setValidationError("Date of birth is required.");
      return;
    }
    setValidationError(undefined);
    onSubmit({ firstName: firstName.trim(), lastName: lastName.trim(), grade: grade.trim(), dateOfBirth, schoolName: schoolName.trim() });
  }

  return (
    <View style={styles.container}>
      <TextField
        label="First name"
        value={firstName}
        onChangeText={setFirstName}
        placeholder="Riya"
        returnKeyType="next"
        onSubmitEditing={() => lastNameRef.current?.focus()}
        blurOnSubmit={false}
      />
      <TextField
        ref={lastNameRef}
        label="Last name"
        value={lastName}
        onChangeText={setLastName}
        placeholder="Sharma"
        returnKeyType="next"
        onSubmitEditing={() => schoolNameRef.current?.focus()}
        blurOnSubmit={false}
      />
      <GradeField label="Grade" value={grade} onChange={setGrade} />
      <DateOfBirthField
        label="Date of birth"
        value={dateOfBirth}
        onChange={setDateOfBirth}
        visible={showDatePicker}
        onRequestOpen={openDatePicker}
        onRequestClose={() => setShowDatePicker(false)}
      />
      <TextField
        ref={schoolNameRef}
        label="School name"
        value={schoolName}
        onChangeText={setSchoolName}
        placeholder="Exact school name as per circulars"
        returnKeyType="done"
        onSubmitEditing={() => Keyboard.dismiss()}
      />
      <Text style={styles.tooltip}>Make sure your child’s school name is entered correctly.</Text>

      {(validationError ?? error) ? <Text style={styles.error}>{validationError ?? error}</Text> : null}
      <Button label={submitLabel} onPress={handleSubmit} loading={submitting} disabled={!isComplete} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {},
  tooltip: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: -spacing.sm,
    marginBottom: spacing.md,
  },
  error: {
    ...typography.caption,
    color: colors.danger,
    marginBottom: spacing.sm,
  },
});
