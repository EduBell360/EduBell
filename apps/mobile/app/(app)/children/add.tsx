import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { Button, TextField, colors, spacing } from "@edubell/ui";
import { ApiError } from "@edubell/api-client";
import { apiClient } from "../../../src/api/client";
import { ScreenHeader } from "../../../src/components/ScreenHeader";

/// Add Child (spec §39, screen 5) — the first real create screen (Part 12).
/// schoolId is deliberately not collected here: it's an optional FK with no
/// UI value yet (school search/picker is explicitly out of scope, spec §14)
/// and can be set later once a school-picker exists.
export default function AddChildScreen() {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [grade, setGrade] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);

  async function handleSubmit() {
    if (!firstName.trim()) {
      setError("First name is required.");
      return;
    }
    setError(undefined);
    setLoading(true);
    try {
      await apiClient.post("/children", {
        firstName: firstName.trim(),
        lastName: lastName.trim() || undefined,
        grade: grade.trim() || undefined,
        dateOfBirth: dateOfBirth.trim() || undefined,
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
        <TextField label="First name" value={firstName} onChangeText={setFirstName} placeholder="Riya" />
        <TextField label="Last name (optional)" value={lastName} onChangeText={setLastName} placeholder="Sharma" />
        <TextField label="Grade (optional)" value={grade} onChangeText={setGrade} placeholder="Grade 5" />
        <TextField
          label="Date of birth (optional)"
          value={dateOfBirth}
          onChangeText={setDateOfBirth}
          placeholder="YYYY-MM-DD"
          error={error}
        />
        <Button label="Save" onPress={handleSubmit} loading={loading} disabled={!firstName.trim()} />
      </View>
    </View>
  );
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
});
