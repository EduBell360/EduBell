import { useCallback, useState } from "react";
import { BackHandler, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Button, colors, spacing, typography } from "@edubell/ui";
import { apiClient } from "../../../src/api/client";
import { ChildForm, type ChildFormValues } from "../../../src/components/ChildForm";
import { SetupStepHeader } from "../../../src/components/SetupStepHeader";
import { useSetupStatus } from "../../../src/store/setup-status";
import { describeApiError } from "../../../src/utils/api-error";
import { toIsoDate } from "../../../src/utils/month";

/// Mandatory setup, step 2 of 2 — reuses ChildForm unchanged (it's already
/// presentational: onSubmit(values), caller owns the API call). Unlike
/// children/add.tsx, a successful add doesn't navigate away — it shows an
/// "Add another child / Done" choice (per explicit instruction), since
/// "at least one child" allows for more than one during setup too. That
/// choice is capped at 2 children total: after the 2nd child is saved,
/// setup goes straight to the list page without offering the choice again
/// — a parent who wants a 3rd+ child adds them later from the normal
/// Children screen, not during mandatory setup.
export default function SetupChildScreen() {
  const setupStatus = useSetupStatus();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [lastAddedName, setLastAddedName] = useState<string | null>(null);
  const [addedCount, setAddedCount] = useState(0);

  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => true);
      return () => subscription.remove();
    }, []),
  );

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
    } catch (err) {
      setError(describeApiError(err, "Couldn't save this child. Check the details and try again."));
      setSubmitting(false);
      return;
    }
    // The add itself succeeded — a hiccup in this best-effort refresh
    // shouldn't be reported as "couldn't save" (it wasn't).
    try {
      await setupStatus.refresh();
    } catch {
      // ignored — see setup/profile.tsx's identical comment
    }
    const newCount = addedCount + 1;
    setAddedCount(newCount);
    setSubmitting(false);
    if (newCount >= 2) {
      // Cap reached — skip the "Add another/Done" choice entirely.
      router.replace("/(app)/(tabs)/list");
      return;
    }
    setLastAddedName(values.firstName);
  }

  function handleDone() {
    router.replace("/(app)/(tabs)/list");
  }

  function handleAddAnother() {
    setLastAddedName(null);
  }

  return (
    <View style={styles.screen}>
      <SetupStepHeader title="Add Your Child" />
      <ScrollView contentContainerStyle={styles.container}>
        {lastAddedName ? (
          <View style={styles.success}>
            <View style={styles.successMessage}>
              <Ionicons name="checkmark-circle" size={48} color={colors.primary} style={styles.successIcon} />
              <Text style={styles.successTitle}>{lastAddedName} added!</Text>
              <Text style={styles.successNote}>You can add more children now, or finish setup and start using EduBell.</Text>
            </View>
            <Button label="Add another child" variant="secondary" onPress={handleAddAnother} />
            <View style={styles.doneSpacer} />
            <Button label="Done" onPress={handleDone} />
          </View>
        ) : (
          <>
            <Text style={styles.intro}>Add your child to start organizing their academic events.</Text>
            <ChildForm submitLabel="Add Child" submitting={submitting} error={error} onSubmit={handleSubmit} />
          </>
        )}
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
    flexGrow: 1,
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  intro: {
    ...typography.body,
    color: colors.textMuted,
    marginBottom: spacing.lg,
  },
  success: {
    flex: 1,
    justifyContent: "center",
  },
  successMessage: {
    alignItems: "center",
  },
  successIcon: {
    marginBottom: spacing.md,
  },
  successTitle: {
    ...typography.title,
    color: colors.text,
    marginBottom: spacing.xs,
  },
  successNote: {
    ...typography.body,
    color: colors.textMuted,
    textAlign: "center",
    marginBottom: spacing.xl,
  },
  doneSpacer: {
    height: spacing.sm,
  },
});
