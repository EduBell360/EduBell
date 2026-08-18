import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { AcademicEvent } from "@edubell/shared-types";
import { Card, colors, radius, spacing, typography } from "@edubell/ui";
import { eventTypeMeta } from "../utils/event-type-meta";
import { eventTypeLabel } from "../utils/event-type-labels";
import { formatForDisplay } from "../utils/datetime";

export interface EventCardProps {
  event: AcademicEvent;
  onPress: () => void;
}

/// Shared list-row for an academic event — used by the dashboard's
/// "Upcoming" list, the Calendar agenda, and the full Events list, so the
/// icon/color coding (event-type-meta.ts) stays identical everywhere.
export function EventCard({ event, onPress }: EventCardProps) {
  const meta = eventTypeMeta(event.eventType);
  const when = event.startDateTime
    ? formatForDisplay(event.startDateTime)
    : event.deadline
      ? `Due ${formatForDisplay(event.deadline)}`
      : null;

  return (
    <Card onPress={onPress} style={styles.card}>
      <View style={[styles.iconWrap, { backgroundColor: meta.bg }]}>
        <Ionicons name={meta.icon} size={20} color={meta.fg} />
      </View>
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={1}>
          {event.title}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {eventTypeLabel(event.eventType)}
          {when ? ` · ${when}` : ""}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: spacing.sm,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    marginRight: spacing.sm + 2,
  },
  body: {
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
});
