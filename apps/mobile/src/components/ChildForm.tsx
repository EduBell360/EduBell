import { useRef, useState } from "react";
import { Keyboard, StyleSheet, Text, TextInput, View } from "react-native";
import { Button, TextField, colors, spacing, typography } from "@edubell/ui";
import { DateOfBirthField } from "./DateOfBirthField";

export interface ChildFormValues {
  firstName: string;
  lastName: string;
  grade: string;
  dateOfBirth: Date;
}

export interface ChildFormInitialValues {
  firstName?: string;
  lastName?: string;
  grade?: string;
  dateOfBirth?: Date | null;
}

interface ChildFormProps {
  initialValues?: ChildFormInitialValues;
  submitLabel: string;
  submitting: boolean;
  error?: string;
  onSubmit: (values: ChildFormValues) => void;
}

/// Shared by Add Child and Edit Child — all four fields are mandatory (per
/// explicit feedback; first name used to be the only required one).
/// Keyboard next/done chains across the text fields, ending by opening the
/// date picker directly — DateOfBirthField has no TextInput of its own for
/// the keyboard to land on, so its visibility is controlled from here.
export function ChildForm({ initialValues, submitLabel, submitting, error, onSubmit }: ChildFormProps) {
  const [firstName, setFirstName] = useState(initialValues?.firstName ?? "");
  const [lastName, setLastName] = useState(initialValues?.lastName ?? "");
  const [grade, setGrade] = useState(initialValues?.grade ?? "");
  const [dateOfBirth, setDateOfBirth] = useState<Date | null>(initialValues?.dateOfBirth ?? null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [validationError, setValidationError] = useState<string | undefined>();

  const lastNameRef = useRef<TextInput>(null);
  const gradeRef = useRef<TextInput>(null);

  const isComplete = Boolean(firstName.trim() && lastName.trim() && grade.trim() && dateOfBirth);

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
    if (!dateOfBirth) {
      setValidationError("Date of birth is required.");
      return;
    }
    setValidationError(undefined);
    onSubmit({ firstName: firstName.trim(), lastName: lastName.trim(), grade: grade.trim(), dateOfBirth });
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
        onSubmitEditing={() => gradeRef.current?.focus()}
        blurOnSubmit={false}
      />
      <TextField
        ref={gradeRef}
        label="Grade"
        value={grade}
        onChangeText={setGrade}
        placeholder="Grade 5"
        returnKeyType="done"
        onSubmitEditing={openDatePicker}
      />
      <DateOfBirthField
        label="Date of birth"
        value={dateOfBirth}
        onChange={setDateOfBirth}
        visible={showDatePicker}
        onRequestOpen={openDatePicker}
        onRequestClose={() => setShowDatePicker(false)}
      />

      {(validationError ?? error) ? <Text style={styles.error}>{validationError ?? error}</Text> : null}
      <Button label={submitLabel} onPress={handleSubmit} loading={submitting} disabled={!isComplete} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {},
  error: {
    ...typography.caption,
    color: colors.danger,
    marginBottom: spacing.sm,
  },
});
