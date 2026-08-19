import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { AcademicEvent } from "@edubell/shared-types";
import { Badge, Button, Card, colors, radius, spacing, typography } from "@edubell/ui";
import { eventTypeLabel } from "../utils/event-type-labels";
import { eventTypeMeta } from "../utils/event-type-meta";
import { formatForDisplay } from "../utils/datetime";

export interface ReviewEventCardProps {
  event: AcademicEvent;
  childName: string;
  busy: boolean;
  onConfirm: () => void;
  onEdit: () => void;
  onRemove: () => void;
}

/// One candidate on the Review Extracted Events screen (spec §33, screen 13
/// — "Here's what we found"). Every card gets the same three actions
/// regardless of how confident the extraction was — the confidence/
/// provenance details themselves are never shown (Business Rule 12); "Looks
/// good" is what spec §33 calls "parent confirmation," "Edit" reuses the
/// existing Edit Event screen, and "Remove" discards a candidate outright.
export function ReviewEventCard({ event, childName, busy, onConfirm, onEdit, onRemove }: ReviewEventCardProps) {
  const meta = eventTypeMeta(event.eventType);
  const when = event.startDateTime
    ? formatForDisplay(event.startDateTime)
    : event.deadline
      ? `Due ${formatForDisplay(event.deadline)}`
      : "No date extracted";

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <View style={[styles.iconWrap, { backgroundColor: meta.bg }]}>
          <Ionicons name={meta.icon} size={20} color={meta.fg} />
        </View>
        <View style={styles.headerBody}>
          <Text style={styles.title} numberOfLines={2}>
            {event.title}
          </Text>
          <Text style={styles.meta}>
            {childName} · {when}
          </Text>
        </View>
      </View>

      <Badge label={eventTypeLabel(event.eventType)} background={meta.bg} foreground={meta.fg} />

      {event.description ? (
        <Text style={styles.description} numberOfLines={4}>
          {event.description}
        </Text>
      ) : null}
      {event.location ? <Text style={styles.meta}>{event.location}</Text> : null}

      <View style={styles.actions}>
        <View style={styles.primaryAction}>
          <Button label="Looks good" onPress={onConfirm} loading={busy} />
        </View>
        <Button label="Edit" variant="secondary" onPress={onEdit} disabled={busy} />
        <Button label="Remove" variant="danger" onPress={onRemove} disabled={busy} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: spacing.md,
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: spacing.sm,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    marginRight: spacing.sm,
  },
  headerBody: {
    flex: 1,
  },
  title: {
    ...typography.bodyBold,
    color: colors.text,
  },
  meta: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 2,
  },
  description: {
    ...typography.body,
    color: colors.text,
    marginTop: spacing.xs,
  },
  actions: {
    flexDirection: "row",
    gap: spacing.xs,
    marginTop: spacing.md,
  },
  primaryAction: {
    flex: 1,
  },
});
