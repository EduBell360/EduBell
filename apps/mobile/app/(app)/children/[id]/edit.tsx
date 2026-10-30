import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { colors, spacing } from "@edubell/ui";
import { ApiError } from "@edubell/api-client";
import type { Child } from "@edubell/shared-types";
import { apiClient } from "../../../../src/api/client";
import { ChildForm, type ChildFormValues } from "../../../../src/components/ChildForm";
import { ScreenHeader } from "../../../../src/components/ScreenHeader";
import { toIsoDate } from "../../../../src/utils/month";

/// Parses the API's "YYYY-MM-DD" string into a real Date, or null — never
/// an invalid-but-truthy Date object, which DateOfBirthField/ChildForm
/// would otherwise treat as "complete" and redisplay as "NaN"-based
/// garbage (reported: a child with no birth date on file).
function parseDateOfBirth(dateString: string | null): Date | null {
  if (!dateString) return null;
  const parsed = new Date(`${dateString}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/// Edit Child — previously there was no way to reach this at all (tapping a
/// child row in Profile & Child Management did nothing), so children could
/// only ever be created, never corrected. There's no GET /children/:id
/// endpoint (only the list-all GET /children), so this fetches the full
/// list and finds the matching id, same as any other consumer of that
/// endpoint would have to.
export default function EditChildScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [child, setChild] = useState<Child | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    apiClient
      .get<Child[]>("/children")
      .then((children) => setChild(children.find((c) => c.id === id) ?? null))
      .finally(() => setLoading(false));
  }, [id]);

  async function handleSubmit(values: ChildFormValues) {
    setError(undefined);
    setSubmitting(true);
    try {
      await apiClient.patch(`/children/${id}`, {
        firstName: values.firstName,
        lastName: values.lastName,
        grade: values.grade,
        dateOfBirth: toIsoDate(values.dateOfBirth),
        schoolName: values.schoolName || undefined,
      });
      router.back();
    } catch (err) {
      setError(
        err instanceof ApiError ? "Couldn't save these changes. Check the details and try again." : "Network error. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Edit Child Profile" mode="back" />
        <View style={styles.centered}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Edit Child Profile" mode="back" />
      <ScrollView contentContainerStyle={styles.container}>
        <ChildForm
          initialValues={
            child
              ? {
                  firstName: child.firstName,
                  lastName: child.lastName ?? "",
                  grade: child.grade ?? "",
                  dateOfBirth: parseDateOfBirth(child.dateOfBirth),
                  schoolName: child.schoolName ?? "",
                }
              : undefined
          }
          submitLabel="Save Changes"
          submitting={submitting}
          error={error}
          onSubmit={handleSubmit}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  container: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
});
