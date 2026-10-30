import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { colors, spacing } from "@edubell/ui";
import { ApiError } from "@edubell/api-client";
import { apiClient } from "../../../src/api/client";
import { ChildForm, type ChildFormValues } from "../../../src/components/ChildForm";
import { ScreenHeader } from "../../../src/components/ScreenHeader";
import { toIsoDate } from "../../../src/utils/month";

/// Add Child (spec §39, screen 5) — the first real create screen (Part 12).
/// schoolId is deliberately not collected here: it's an optional FK with no
/// UI value yet (school search/picker is explicitly out of scope, spec §14)
/// and can be set later once a school-picker exists. Form fields/validation
/// live in the shared ChildForm (also used by Edit Child).
export default function AddChildScreen() {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | undefined>();

  async function handleSubmit(values: ChildFormValues) {
    setError(undefined);
    setSubmitting(true);
    try {
      await apiClient.post("/children", {
        firstName: values.firstName,
        lastName: values.lastName,
        grade: values.grade,
        dateOfBirth: toIsoDate(values.dateOfBirth),
        schoolName: values.schoolName || undefined,
      });
      router.back();
    } catch (err) {
      setError(err instanceof ApiError ? "Couldn't save this child. Check the details and try again." : "Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Add Child" mode="back" />
      <ScrollView contentContainerStyle={styles.container}>
        <ChildForm submitLabel="Save" submitting={submitting} error={error} onSubmit={handleSubmit} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
});
