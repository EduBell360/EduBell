import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { AcademicDocument } from "@edubell/shared-types";
import { Card, colors, radius, spacing, typography } from "@edubell/ui";
import {
  DOCUMENT_STATUS_COPY,
  DOCUMENT_STATUS_ICON,
  DOCUMENT_TERMINAL_STATUSES,
  isDocumentFailureStatus,
} from "../utils/document-status-labels";

export interface InboxDocumentRowProps {
  document: AcademicDocument;
  onPress: () => void;
}

/// One row on the Inbox tab — a full document history, so a
/// COMPLETED document with nothing left to review shows the same card
/// shape as an in-flight one, just with different icon/copy/count. Reuses
/// the exact status copy/icon map the Processing Status screen uses so the
/// two never say different things about the same status.
export function InboxDocumentRow({ document, onPress }: InboxDocumentRowProps) {
  const isTerminal = DOCUMENT_TERMINAL_STATUSES.has(document.status);
  const isFailure = isDocumentFailureStatus(document.status);
  const iconColor = isFailure ? colors.danger : colors.primary;
  const iconBg = isFailure ? colors.dangerLight : colors.primaryLight;

  const countLine =
    document.pendingReviewCount > 0
      ? `${document.pendingReviewCount} event${document.pendingReviewCount === 1 ? "" : "s"} to review`
      : document.activeEventsCount > 0
        ? `${document.activeEventsCount} event${document.activeEventsCount === 1 ? "" : "s"} added`
        : null;

  return (
    <Pressable onPress={onPress} accessibilityRole="button">
      <Card style={styles.card}>
        <View style={[styles.iconWrap, { backgroundColor: iconBg }]}>
          <Ionicons name={DOCUMENT_STATUS_ICON[document.status] ?? "document-outline"} size={20} color={iconColor} />
        </View>
        <View style={styles.body}>
          <Text style={styles.filename} numberOfLines={1}>
            {document.originalFilename}
          </Text>
          <Text style={styles.status} numberOfLines={1}>
            {isTerminal && countLine ? countLine : (DOCUMENT_STATUS_COPY[document.status] ?? document.status)}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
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
  body: {
    flex: 1,
  },
  filename: {
    ...typography.bodyBold,
    color: colors.text,
  },
  status: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 2,
  },
});
