import { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Button, colors, spacing, typography } from "@edubell/ui";
import type { AcademicEvent } from "@edubell/shared-types";
import { apiClient } from "../../../../src/api/client";
import { eventTypeLabel } from "../../../../src/utils/event-type-labels";
import { formatForDisplay } from "../../../../src/utils/datetime";

/// Event Details (spec §39, screen 8 — read side; edit lives at
/// events/[id]/edit.tsx). Deliberately does not surface the provenance
/// quartet (createdBy/inputSource/origin/processingMethod) — spec §35: "Do
/// not expose technical provenance fields to parents."
export default function EventDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [event, setEvent] = useState<AcademicEvent | null>(null);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      apiClient
        .get<AcademicEvent>(`/events/${id}`)
        .then(setEvent)
        .finally(() => setLoading(false));
    }, [id]),
  );

  async function handleDelete() {
    setDeleting(true);
    try {
      await apiClient.delete(`/events/${id}`);
      router.back();
    } finally {
      setDeleting(false);
    }
  }

  if (loading || !event) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>{event.title}</Text>
      <Text style={styles.category}>{eventTypeLabel(event.eventType)}</Text>

      {event.startDateTime ? <DetailRow label="Starts" value={formatForDisplay(event.startDateTime)} /> : null}
      {event.deadline ? <DetailRow label="Deadline" value={formatForDisplay(event.deadline)} /> : null}
      {event.location ? <DetailRow label="Location" value={event.location} /> : null}
      {event.description ? <DetailRow label="Details" value={event.description} /> : null}

      <View style={styles.actions}>
        <Button label="Edit" onPress={() => router.push(`/(app)/events/${event.id}/edit`)} />
        <Button label="Delete" variant="secondary" loading={deleting} onPress={handleDelete} />
      </View>
    </ScrollView>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: spacing.lg,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.background,
  },
  title: {
    ...typography.title,
    color: colors.text,
  },
  category: {
    ...typography.body,
    color: colors.primary,
    fontWeight: "600",
    marginTop: spacing.xs,
    marginBottom: spacing.lg,
  },
  row: {
    marginBottom: spacing.md,
  },
  rowLabel: {
    ...typography.caption,
    color: colors.textMuted,
  },
  rowValue: {
    ...typography.body,
    color: colors.text,
  },
  actions: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
});
