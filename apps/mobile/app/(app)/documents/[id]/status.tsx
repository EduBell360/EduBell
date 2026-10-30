import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Button, Card, colors, radius, spacing, typography } from "@edubell/ui";
import type { AcademicDocument } from "@edubell/shared-types";
import { apiClient } from "../../../../src/api/client";
import { ScreenHeader } from "../../../../src/components/ScreenHeader";
import { DOCUMENT_STATUS_COPY, DOCUMENT_STATUS_ICON, DOCUMENT_TERMINAL_STATUSES, isDocumentFailureStatus } from "../../../../src/utils/document-status-labels";

const POLL_INTERVAL_MS = 3000;

/// Processing Status (spec §39, screen 12). Polls GET /api/v1/documents/:id,
/// tracking the document_status state machine (spec §20) until it reaches
/// a terminal state — never keeps an HTTP request open waiting for this
/// (spec §23); each poll is its own independent, fast request.
export default function ProcessingStatusScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [document, setDocument] = useState<AcademicDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [reprocessing, setReprocessing] = useState(false);
  // Bumped by handleReprocess to restart the polling effect below — the
  // document's status flips back to SCANNING (non-terminal), so the same
  // poll loop that ran after upload needs to run again.
  const [pollGeneration, setPollGeneration] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    async function poll() {
      try {
        const result = await apiClient.get<AcademicDocument>(`/documents/${id}`);
        if (cancelled) return;
        setDocument(result);
        setLoading(false);
        if (!DOCUMENT_TERMINAL_STATUSES.has(result.status)) {
          timer = setTimeout(poll, POLL_INTERVAL_MS);
        }
      } catch {
        if (!cancelled) setLoading(false);
      }
    }
    poll();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [id, pollGeneration]);

  /// Force a fresh scan/OCR/AI run against the same uploaded file — needed
  /// because re-uploading the identical bytes just returns the existing,
  /// already-terminal document via content-hash dedup rather than doing any
  /// new work (confirmed as a real point of confusion testing this).
  async function handleReprocess() {
    if (!document) return;
    setReprocessing(true);
    try {
      const result = await apiClient.post<AcademicDocument>(`/documents/${document.id}/reprocess`);
      setDocument(result);
      setLoading(false);
      setPollGeneration((generation) => generation + 1);
    } catch {
      // Best-effort — the button just stays available to try again.
    } finally {
      setReprocessing(false);
    }
  }

  if (loading || !document) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Processing Status" mode="back" />
        <View style={styles.centered}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </View>
    );
  }

  const isTerminal = DOCUMENT_TERMINAL_STATUSES.has(document.status);
  const isFailure = isDocumentFailureStatus(document.status);

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Processing Status" mode="back" />
      <View style={styles.container}>
        <Card style={styles.card}>
          <Text style={styles.filename} numberOfLines={2}>
            {document.originalFilename}
          </Text>

          {!isTerminal ? (
            <ActivityIndicator color={colors.primary} style={styles.spinner} />
          ) : (
            <View style={[styles.statusIcon, isFailure ? styles.statusIconDanger : styles.statusIconSuccess]}>
              <Ionicons
                name={DOCUMENT_STATUS_ICON[document.status] ?? "information-circle-outline"}
                size={28}
                color={isFailure ? colors.danger : colors.primary}
              />
            </View>
          )}

          <Text style={styles.status}>{DOCUMENT_STATUS_COPY[document.status] ?? document.status}</Text>
          {document.rejectionReason ? <Text style={styles.reason}>{document.rejectionReason}</Text> : null}
        </Card>

        {document.status === "REVIEW_REQUIRED" ? (
          <Button label="Review Events" onPress={() => router.replace(`/(app)/documents/${document.id}/review`)} />
        ) : null}
        {isTerminal && document.status !== "DELETED" ? (
          <Button label="Reprocess Document" variant="secondary" onPress={handleReprocess} loading={reprocessing} />
        ) : null}
        {isTerminal ? <Button label="Done" variant="secondary" onPress={() => router.replace("/(app)/(tabs)/list")} /> : null}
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
    flex: 1,
    padding: spacing.lg,
    justifyContent: "center",
    gap: spacing.md,
  },
  card: {
    alignItems: "center",
    paddingVertical: spacing.xl,
  },
  filename: {
    ...typography.heading,
    color: colors.text,
    textAlign: "center",
    marginBottom: spacing.md,
  },
  spinner: {
    marginBottom: spacing.md,
  },
  statusIcon: {
    width: 56,
    height: 56,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  statusIconSuccess: {
    backgroundColor: colors.primaryLight,
  },
  statusIconDanger: {
    backgroundColor: colors.dangerLight,
  },
  status: {
    ...typography.body,
    color: colors.textMuted,
    textAlign: "center",
  },
  reason: {
    ...typography.caption,
    color: colors.danger,
    textAlign: "center",
    marginTop: spacing.sm,
  },
});
