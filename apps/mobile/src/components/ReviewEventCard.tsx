import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { AcademicEvent, Child } from "@edubell/shared-types";
import { Badge, Button, Card, ChipSelect, colors, radius, spacing, typography } from "@edubell/ui";
import { eventTypeLabel } from "../utils/event-type-labels";
import { eventTypeMeta } from "../utils/event-type-meta";
import { formatForDisplay } from "../utils/datetime";

export interface ReviewEventCardProps {
  event: AcademicEvent;
  childName: string;
  /// Only needed for the childId === null (unassigned) case — the pool for
  /// the required child picker in place of Confirm/Edit/Remove.
  availableChildren: Child[];
  busy: boolean;
  onConfirm: () => void;
  onEdit: () => void;
  onRemove: () => void;
  /// Called with the picked childId when an unassigned candidate's "Assign
  /// & Confirm" button is pressed. Only relevant when event.childId is null.
  onAssign: (childId: string) => void;
}

/// One candidate on the Review Extracted Events screen (spec §33, screen 13
/// — "Here's what we found"). Every card gets the same three actions
/// regardless of how confident the extraction was — the confidence/
/// provenance details themselves are never shown (Business Rule 12); "Looks
/// good" is what spec §33 calls "parent confirmation," "Edit" reuses the
/// existing Edit Event screen, and "Remove" discards a candidate outright.
///
/// A candidate the deterministic child-matcher couldn't confidently assign
/// (event.childId === null — spec §31: "Do NOT guess. Ask parent to select
/// the child.") shows a required child picker instead: there's no child yet
/// to edit/confirm against, so Assign & Confirm folds "pick a child" and
/// "parent confirmation" into one action. Remove is still offered — a
/// parent may just not want this event at all.
export function ReviewEventCard({ event, childName, availableChildren, busy, onConfirm, onEdit, onRemove, onAssign }: ReviewEventCardProps) {
  const meta = eventTypeMeta(event.eventType);
  const when = event.startDateTime
    ? formatForDisplay(event.startDateTime)
    : event.deadline
      ? `Due ${formatForDisplay(event.deadline)}`
      : "No date extracted";
  const [pickedChildId, setPickedChildId] = useState<string | null>(null);
  const unassigned = event.childId === null;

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
            {unassigned ? when : `${childName} · ${when}`}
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

      {unassigned ? (
        <>
          <ChipSelect
            label="Which child is this for?"
            options={availableChildren.map((c) => ({ value: c.id, label: c.firstName }))}
            value={pickedChildId}
            onChange={setPickedChildId}
          />
          <View style={styles.actions}>
            <View style={styles.primaryAction}>
              <Button label="Assign & Confirm" onPress={() => pickedChildId && onAssign(pickedChildId)} loading={busy} disabled={!pickedChildId} />
            </View>
            <Button label="Remove" variant="danger" onPress={onRemove} disabled={busy} />
          </View>
        </>
      ) : (
        <View style={styles.actions}>
          <View style={styles.primaryAction}>
            <Button label="Looks good" onPress={onConfirm} loading={busy} />
          </View>
          <Button label="Edit" variant="secondary" onPress={onEdit} disabled={busy} />
          <Button label="Remove" variant="danger" onPress={onRemove} disabled={busy} />
        </View>
      )}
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
