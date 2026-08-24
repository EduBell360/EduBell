import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { colors, spacing, typography } from "@edubell/ui";
import { ApiError } from "@edubell/api-client";
import type { Child } from "@edubell/shared-types";
import { apiClient } from "../../../src/api/client";
import { EventForm, type EventFormValues } from "../../../src/components/EventForm";
import { ScreenHeader } from "../../../src/components/ScreenHeader";
import { parseLocalDateTimeInput } from "../../../src/utils/datetime";

/// Add Academic Event — manual entry (spec §39, screen 7; spec §4), moved
/// here from events/add.tsx (now a chooser between this and document
/// upload). The category picker is constrained to MANUAL_EVENT_CATEGORIES
/// client-side (Business Rule 9) — the API's @IsAcademicEventType validator
/// is the authoritative, server-side enforcement of the same rule; a 400
/// from it (defense in depth, shouldn't normally trigger) surfaces via
/// `error` below.
export default function AddEventManualScreen() {
  const [children, setChildren] = useState<Child[]>([]);
  const [loadingChildren, setLoadingChildren] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    apiClient
      .get<Child[]>("/children")
      .then(setChildren)
      .finally(() => setLoadingChildren(false));
  }, []);

  async function handleSubmit(values: EventFormValues) {
    const startDateTime = parseLocalDateTimeInput(values.startDateTime);
    const deadline = parseLocalDateTimeInput(values.deadline);
    if (startDateTime === null || deadline === null) {
      setError("Dates must be in YYYY-MM-DD or YYYY-MM-DD HH:mm format.");
      return;
    }

    setError(undefined);
    setSubmitting(true);
    try {
      await apiClient.post("/events", {
        childId: values.childId,
        title: values.title,
        eventType: values.eventType,
        startDateTime,
        deadline,
        description: values.description.trim() || undefined,
        location: values.location.trim() || undefined,
      });
      router.back();
    } catch (err) {
      if (err instanceof ApiError && Array.isArray((err.body as { message?: unknown })?.message)) {
        setError(((err.body as { message: string[] }).message)[0]);
      } else {
        setError("Couldn't save this event. Please check the details and try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (loadingChildren) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Add Academic Event" mode="back" />
        <View style={styles.centered}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </View>
    );
  }

  if (children.length === 0) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Add Academic Event" mode="back" />
        <View style={styles.centered}>
          <Text style={styles.emptyTitle}>Add a child first</Text>
          <Text style={styles.emptyNote}>Every event needs a child to belong to.</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Add Academic Event" mode="back" />
      <EventForm children={children} submitLabel="Save Event" submitting={submitting} error={error} onSubmit={handleSubmit} />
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
    padding: spacing.lg,
  },
  emptyTitle: {
    ...typography.heading,
    color: colors.text,
  },
  emptyNote: {
    ...typography.body,
    color: colors.textMuted,
    marginTop: spacing.xs,
    textAlign: "center",
  },
});
