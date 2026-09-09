import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { colors } from "@edubell/ui";
import { ApiError } from "@edubell/api-client";
import type { AcademicEvent, Child } from "@edubell/shared-types";
import { apiClient } from "../../../../src/api/client";
import { EventForm, type EventFormValues } from "../../../../src/components/EventForm";
import { ScreenHeader } from "../../../../src/components/ScreenHeader";
import { parseLocalDateTimeInput, formatForDisplay } from "../../../../src/utils/datetime";
import { ALL_EVENT_CATEGORY_OPTIONS } from "../../../../src/utils/event-type-labels";

/// Edit Event (spec §39, screen 8; spec §33 "Parent can edit"). Every field
/// change here lands as a Business-Rule-7 history row server-side
/// (EventHistoryService, Part 10) — this screen doesn't need to know that,
/// it just PATCHes whatever changed.
export default function EditEventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [event, setEvent] = useState<AcademicEvent | null>(null);
  const [children, setChildren] = useState<Child[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    Promise.all([apiClient.get<AcademicEvent>(`/events/${id}`), apiClient.get<Child[]>("/children")])
      .then(([fetchedEvent, fetchedChildren]) => {
        setEvent(fetchedEvent);
        setChildren(fetchedChildren);
      })
      .finally(() => setLoading(false));
  }, [id]);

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
      await apiClient.patch(`/events/${id}`, {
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
        setError("Couldn't save these changes. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (loading || !event) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Edit Event" mode="back" />
        <View style={styles.centered}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Edit Event" mode="back" />
      <EventForm
        children={children}
        submitLabel="Save Changes"
        submitting={submitting}
        error={error}
        onSubmit={handleSubmit}
        categoryOptions={ALL_EVENT_CATEGORY_OPTIONS}
        initialValues={{
          childId: event.childId ?? "",
          title: event.title,
          eventType: event.eventType,
          startDateTime: formatForDisplay(event.startDateTime),
          deadline: formatForDisplay(event.deadline),
          description: event.description ?? "",
          location: event.location ?? "",
        }}
      />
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
});
