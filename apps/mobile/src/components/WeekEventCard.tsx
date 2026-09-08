import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { AcademicEvent } from "@edubell/shared-types";
import { Card, colors, radius, spacing, typography } from "@edubell/ui";
import { eventTypeMeta } from "../utils/event-type-meta";
import { relevantDate } from "../utils/event-sort";
import { formatShortWeekdayDate } from "../utils/month";

export interface WeekEventCardProps {
  event: AcademicEvent;
  childName: string;
  onPress: () => void;
}

/// Home page's weekly-digest row (spec: line 1 date + event type icon +
/// event name, line 2 child name, line 3 description) — distinct from
/// EventCard, which shows neither child name nor description and is used
/// by List/History's timeline instead.
export function WeekEventCard({ event, childName, onPress }: WeekEventCardProps) {
  const meta = eventTypeMeta(event.eventType);
  const date = relevantDate(event);

  return (
    <Card onPress={onPress} style={styles.card}>
      <View style={styles.headerRow}>
        {date ? <Text style={styles.date}>{formatShortWeekdayDate(date)}</Text> : null}
        <View style={[styles.iconWrap, { backgroundColor: meta.bg }]}>
          <Ionicons name={meta.icon} size={14} color={meta.fg} />
        </View>
        <Text style={styles.title} numberOfLines={1}>
          {event.title}
        </Text>
      </View>
      {childName ? <Text style={styles.childName}>{childName}</Text> : null}
      {event.description ? (
        <Text style={styles.description} numberOfLines={3}>
          {event.description}
        </Text>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: spacing.sm,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  date: {
    ...typography.caption,
    color: colors.textMuted,
    fontWeight: "700",
  },
  iconWrap: {
    width: 22,
    height: 22,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    ...typography.bodyBold,
    color: colors.text,
    flex: 1,
  },
  childName: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: "600",
    marginTop: spacing.xs,
  },
  description: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 2,
  },
});
