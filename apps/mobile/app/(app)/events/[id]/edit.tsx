import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { colors, spacing, typography } from "@edubell/ui";
import { ApiError } from "@edubell/api-client";
import { EventStatus, type AcademicEvent, type Child } from "@edubell/shared-types";
import { apiClient } from "../../../../src/api/client";
import { EventForm, type EventFormValues } from "../../../../src/components/EventForm";
import { ScreenHeader } from "../../../../src/components/ScreenHeader";
import { parseLocalDateTimeInput, formatForDisplay } from "../../../../src/utils/datetime";
import { relevantDate } from "../../../../src/utils/event-sort";
import { ALL_EVENT_CATEGORY_OPTIONS } from "../../../../src/utils/event-type-labels";
import { startOfDay } from "../../../../src/utils/month";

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
      if (err instanceof ApiError) {
        const message = (err.body as { message?: unknown } | undefined)?.message;
        if (Array.isArray(message)) {
          setError(message[0]);
        } else if (typeof message === "string") {
          // Covers the API's own past-event guard (a plain BadRequestException
          // string, not the array class-validator produces) — surfaces it
          // directly instead of falling back to the generic message below,
          // for the rare race where the event was still editable when this
          // screen loaded but crossed into "past" while the form was open.
          setError(message);
        } else {
          setError("Couldn't save these changes. Please try again.");
        }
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

  // Defense-in-depth against a direct/stale navigation to this route (the
  // Edit button itself is already hidden for a past event on Event
  // Details) — matches the API's own PATCH guard, including its
  // PENDING_REVIEW exemption (documents/[id]/review.tsx reuses this same
  // screen to let a parent correct a wrong OCR-extracted date before
  // confirming), so this never reaches the form only to have every save
  // attempt rejected.
  const eventDate = relevantDate(event);
  const isPast =
    event.status !== EventStatus.PENDING_REVIEW && eventDate !== null && eventDate.getTime() < startOfDay(new Date()).getTime();
  if (isPast) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Edit Event" mode="back" />
        <View style={styles.centered}>
          <Text style={styles.blockedText}>This event is in the past and can no longer be edited. You can delete it from Event Details instead.</Text>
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
    paddingHorizontal: spacing.xl,
  },
  blockedText: {
    ...typography.body,
    color: colors.textMuted,
    textAlign: "center",
  },
});
