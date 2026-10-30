import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Badge, Button, Card, colors, radius, spacing, typography } from "@edubell/ui";
import type { AcademicEvent } from "@edubell/shared-types";
import { apiClient } from "../../../../src/api/client";
import { ScreenHeader } from "../../../../src/components/ScreenHeader";
import { eventTypeLabel } from "../../../../src/utils/event-type-labels";
import { eventTypeMeta } from "../../../../src/utils/event-type-meta";
import { formatForDisplay } from "../../../../src/utils/datetime";
import { relevantDate } from "../../../../src/utils/event-sort";
import { startOfDay } from "../../../../src/utils/month";

/// Event Details (spec §39, screen 8 — read side; edit lives at
/// events/[id]/edit.tsx). Deliberately does not surface the provenance
/// quartet (createdBy/inputSource/origin/processingMethod) — spec §35: "Do
/// not expose technical provenance fields to parents."
///
/// This screen is reachable by pushing across the (tabs) bottom-tab
/// navigator's boundary (from List View, History, or Calendar View's inline
/// event rows) — plain router.back() isn't reliable for that hop (reported:
/// "no way to get back to original view" from Calendar/Pie View), so
/// callers from inside (tabs) pass an explicit `from` tab route and this
/// screen navigates there directly via router.replace() instead of relying
/// on pop-history.
export default function EventDetailsScreen() {
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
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

  function goBack() {
    if (from) {
      router.replace(from);
    } else {
      router.back();
    }
  }

  function confirmDelete() {
    Alert.alert(
      "Delete this event?",
      `"${event?.title ?? "This event"}" will be permanently removed. This can't be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: handleDelete },
      ],
    );
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      await apiClient.delete(`/events/${id}`);
      goBack();
    } finally {
      setDeleting(false);
    }
  }

  if (loading || !event) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Event Details" mode="back" onBack={goBack} />
        <View style={styles.centered}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </View>
    );
  }

  const meta = eventTypeMeta(event.eventType);
  // Matches monthly.tsx's own "upcoming" definition (and the API's matching
  // IST-calendar-day guard on PATCH /events/:id) — an event earlier today is
  // still editable all day, only a strictly past calendar day is blocked.
  const eventDate = relevantDate(event);
  const isPast = eventDate !== null && eventDate.getTime() < startOfDay(new Date()).getTime();

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Event Details" mode="back" onBack={goBack} />
      <ScrollView contentContainerStyle={styles.container}>
        <Card style={styles.headerCard}>
          <View style={[styles.iconWrap, { backgroundColor: meta.bg }]}>
            <Ionicons name={meta.icon} size={26} color={meta.fg} />
          </View>
          <Text style={styles.title}>{event.title}</Text>
          <Badge label={eventTypeLabel(event.eventType)} background={meta.bg} foreground={meta.fg} />
        </Card>

        <Card style={styles.detailsCard}>
          {event.startDateTime ? <DetailRow icon="time-outline" label="Starts" value={formatForDisplay(event.startDateTime)} /> : null}
          {event.deadline ? <DetailRow icon="alarm-outline" label="Deadline" value={formatForDisplay(event.deadline)} /> : null}
          {event.location ? <DetailRow icon="location-outline" label="Location" value={event.location} /> : null}
          {event.description ? <DetailRow icon="document-text-outline" label="Details" value={event.description} /> : null}
          {!event.startDateTime && !event.deadline && !event.location && !event.description ? (
            <Text style={styles.noDetails}>No further details added.</Text>
          ) : null}
        </Card>

        {isPast ? <Text style={styles.pastNote}>This event is in the past — it can only be deleted.</Text> : null}
        <View style={[styles.actions, isPast && styles.actionsAfterNote]}>
          {isPast ? null : <Button label="Edit" compact onPress={() => router.push(`/(app)/events/${event.id}/edit`)} />}
          <Button label="Delete" variant="danger" compact loading={deleting} onPress={confirmDelete} />
        </View>
      </ScrollView>
    </View>
  );
}

function DetailRow({ icon, label, value }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Ionicons name={icon} size={18} color={colors.textMuted} style={styles.rowIcon} />
      <View style={styles.rowBody}>
        <Text style={styles.rowLabel}>{label}</Text>
        <Text style={styles.rowValue}>{value}</Text>
      </View>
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
  headerCard: {
    alignItems: "flex-start",
    marginBottom: spacing.md,
  },
  iconWrap: {
    width: 52,
    height: 52,
    borderRadius: radius.lg,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.sm,
  },
  title: {
    ...typography.title,
    color: colors.text,
    marginBottom: spacing.sm,
  },
  detailsCard: {
    gap: spacing.md,
  },
  row: {
    flexDirection: "row",
  },
  rowIcon: {
    marginRight: spacing.sm,
    marginTop: 2,
  },
  rowBody: {
    flex: 1,
  },
  rowLabel: {
    ...typography.caption,
    color: colors.textMuted,
  },
  rowValue: {
    ...typography.body,
    color: colors.text,
    marginTop: 2,
  },
  noDetails: {
    ...typography.body,
    color: colors.textMuted,
  },
  pastNote: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: "right",
    marginTop: spacing.lg,
  },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  actionsAfterNote: {
    marginTop: spacing.sm,
  },
});
