import { useRef, useState } from "react";
import { Keyboard, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { Button, TextField, colors, spacing, typography } from "@edubell/ui";
import { ApiError } from "@edubell/api-client";
import { apiClient } from "../../../src/api/client";
import { DateOfBirthField } from "../../../src/components/DateOfBirthField";
import { ScreenHeader } from "../../../src/components/ScreenHeader";

/// Add Child (spec §39, screen 5) — the first real create screen (Part 12).
/// schoolId is deliberately not collected here: it's an optional FK with no
/// UI value yet (school search/picker is explicitly out of scope, spec §14)
/// and can be set later once a school-picker exists. Date of birth uses a
/// real native date picker (DateOfBirthField) rather than free text — the
/// one exception to this app's usual plain-text date convention; the
/// underlying Date is converted to an ISO "YYYY-MM-DD" string here before
/// it hits CreateChildDto's @IsDateString.
///
/// All four fields are mandatory (per explicit feedback — previously only
/// first name was required). Each TextField's keyboard "next"/"done" action
/// chains focus to the next field, ending by opening the date picker
/// directly (DateOfBirthField has no TextInput of its own for the keyboard
/// to land on, so its visibility is controlled from here instead of
/// internal state).
export default function AddChildScreen() {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [grade, setGrade] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState<Date | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);

  const lastNameRef = useRef<TextInput>(null);
  const gradeRef = useRef<TextInput>(null);

  const isComplete = Boolean(firstName.trim() && lastName.trim() && grade.trim() && dateOfBirth);

  function openDatePicker() {
    Keyboard.dismiss();
    setShowDatePicker(true);
  }

  async function handleSubmit() {
    if (!firstName.trim()) {
      setError("First name is required.");
      return;
    }
    if (!lastName.trim()) {
      setError("Last name is required.");
      return;
    }
    if (!grade.trim()) {
      setError("Grade is required.");
      return;
    }
    if (!dateOfBirth) {
      setError("Date of birth is required.");
      return;
    }

    setError(undefined);
    setLoading(true);
    try {
      await apiClient.post("/children", {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        grade: grade.trim(),
        dateOfBirth: toIsoDate(dateOfBirth),
      });
      router.back();
    } catch (err) {
      setError(err instanceof ApiError ? "Couldn't save this child. Check the details and try again." : "Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Add Child" mode="back" />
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

        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button label="Save" onPress={handleSubmit} loading={loading} disabled={!isComplete} />
      </View>
    </View>
  );
}

function toIsoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    flex: 1,
    padding: spacing.lg,
  },
  error: {
    ...typography.caption,
    color: colors.danger,
    marginBottom: spacing.sm,
  },
});
