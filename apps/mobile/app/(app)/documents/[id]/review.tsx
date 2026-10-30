import { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Button, colors, spacing, typography } from "@edubell/ui";
import type { AcademicDocument, AcademicEvent, Child } from "@edubell/shared-types";
import { apiClient } from "../../../../src/api/client";
import { ScreenHeader } from "../../../../src/components/ScreenHeader";
import { ReviewEventCard } from "../../../../src/components/ReviewEventCard";

/// Review Extracted Events (spec §33, §39 screen 13) — "Here's what we
/// found." Every event from this document gets the same Confirm/Edit/Remove
/// actions regardless of how confident the extraction was; confirming is
/// what spec §33 calls "parent confirmation" and is idempotent server-side,
/// so it's safe to offer even for an already-AUTO_ACCEPT event. Refetches on
/// focus so returning from the (reused, Part 14) Edit Event screen picks up
/// any changes.
export default function ReviewExtractedEventsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [events, setEvents] = useState<AcademicEvent[] | null>(null);
  const [children, setChildren] = useState<Child[]>([]);
  const [document, setDocument] = useState<AcademicDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | undefined>();

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      Promise.all([
        apiClient.get<AcademicEvent[]>(`/events?sourceDocumentId=${id}`),
        apiClient.get<Child[]>("/children"),
        apiClient.get<AcademicDocument>(`/documents/${id}`),
      ])
        .then(([fetchedEvents, fetchedChildren, fetchedDocument]) => {
          setEvents(fetchedEvents);
          setChildren(fetchedChildren);
          setDocument(fetchedDocument);
        })
        .finally(() => setLoading(false));
    }, [id]),
  );

  async function handleConfirm(eventId: string) {
    setBusyId(eventId);
    setActionError(undefined);
    try {
      await apiClient.post(`/events/${eventId}/confirm`);
      setEvents((prev) => (prev ?? []).filter((e) => e.id !== eventId));
    } catch {
      setActionError("Couldn't save that — please try again.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleRemove(eventId: string) {
    setBusyId(eventId);
    setActionError(undefined);
    try {
      await apiClient.delete(`/events/${eventId}`);
      setEvents((prev) => (prev ?? []).filter((e) => e.id !== eventId));
    } catch {
      setActionError("Couldn't remove that — please try again.");
    } finally {
      setBusyId(null);
    }
  }

  /// A candidate the child-matcher couldn't confidently assign (event.childId
  /// null) — picking a child on this screen IS the parent confirmation, so
  /// this does both in one action via the two existing endpoints rather than
  /// needing a new combined one.
  async function handleAssign(eventId: string, childId: string) {
    setBusyId(eventId);
    setActionError(undefined);
    try {
      await apiClient.patch(`/events/${eventId}`, { childId });
      await apiClient.post(`/events/${eventId}/confirm`);
      setEvents((prev) => (prev ?? []).filter((e) => e.id !== eventId));
    } catch {
      setActionError("Couldn't save that — please try again.");
    } finally {
      setBusyId(null);
    }
  }

  function childName(childId: string | null): string {
    return children.find((c) => c.id === childId)?.firstName ?? "your child";
  }

  if (loading && events === null) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Review Extracted Events" mode="back" />
        <View style={styles.centered}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </View>
    );
  }

  const remaining = events ?? [];

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Review Extracted Events" mode="back" />
      {remaining.length === 0 ? (
        <View style={styles.centered}>
          <Text style={styles.doneTitle}>All caught up!</Text>
          <Text style={styles.doneNote}>
            {document?.rejectionReason ?? "Every event from this document has been reviewed."}
          </Text>
          <Button label="Back to List View" onPress={() => router.replace("/(app)/(tabs)/list")} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.container}>
          <Text style={styles.intro}>Here&apos;s what we found — review each one before it&apos;s saved.</Text>
          {actionError ? <Text style={styles.error}>{actionError}</Text> : null}
          {remaining.map((event) => (
            <ReviewEventCard
              key={event.id}
              event={event}
              childName={childName(event.childId)}
              availableChildren={children}
              busy={busyId === event.id}
              onConfirm={() => handleConfirm(event.id)}
              onEdit={() => router.push(`/(app)/events/${event.id}/edit`)}
              onRemove={() => handleRemove(event.id)}
              onAssign={(childId) => handleAssign(event.id, childId)}
            />
          ))}
        </ScrollView>
      )}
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
  container: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  intro: {
    ...typography.body,
    color: colors.textMuted,
    marginBottom: spacing.md,
  },
  doneTitle: {
    ...typography.heading,
    color: colors.text,
    marginBottom: spacing.xs,
  },
  doneNote: {
    ...typography.body,
    color: colors.textMuted,
    textAlign: "center",
    marginBottom: spacing.lg,
  },
  error: {
    ...typography.caption,
    color: colors.danger,
    marginBottom: spacing.sm,
  },
});
