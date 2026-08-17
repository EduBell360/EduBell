import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Button, colors, spacing, typography } from "@edubell/ui";
import type { AcademicDocument } from "@edubell/shared-types";
import { apiClient } from "../../../../src/api/client";

const POLL_INTERVAL_MS = 3000;
// A document only ever leaves these states once Part 18 (malware scan) and
// Part 19-21 (OCR/AI/business-rules) actually consume the queue this app
// enqueues to — until then, polling is harmless (just confirms the
// document is still exactly where the Part 15 upload API left it).
const TERMINAL_STATUSES = new Set(["COMPLETED", "REVIEW_REQUIRED", "REJECTED", "FAILED", "DELETED"]);

const STATUS_COPY: Record<string, string> = {
  UPLOADED: "Received — starting the security scan.",
  QUARANTINED: "Waiting for the security scan.",
  SCANNING: "Running a security scan…",
  REJECTED: "This file was rejected and can't be processed.",
  READY_FOR_PROCESSING: "Queued for text extraction.",
  PROCESSING: "Reading the document and finding events…",
  REVIEW_REQUIRED: "We found some events — take a look.",
  COMPLETED: "All done — events have been added.",
  FAILED: "Something went wrong processing this document.",
  DELETED: "This document was deleted.",
};

/// Processing Status (spec §39, screen 12). Polls GET /api/v1/documents/:id,
/// tracking the document_status state machine (spec §20) until it reaches
/// a terminal state — never keeps an HTTP request open waiting for this
/// (spec §23); each poll is its own independent, fast request.
export default function ProcessingStatusScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [document, setDocument] = useState<AcademicDocument | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    async function poll() {
      try {
        const result = await apiClient.get<AcademicDocument>(`/documents/${id}`);
        if (cancelled) return;
        setDocument(result);
        setLoading(false);
        if (!TERMINAL_STATUSES.has(result.status)) {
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
  }, [id]);

  if (loading || !document) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  const isTerminal = TERMINAL_STATUSES.has(document.status);

  return (
    <View style={styles.container}>
      <Text style={styles.filename}>{document.originalFilename}</Text>
      {!isTerminal ? <ActivityIndicator color={colors.primary} style={styles.spinner} /> : null}
      <Text style={styles.status}>{STATUS_COPY[document.status] ?? document.status}</Text>
      {document.rejectionReason ? <Text style={styles.reason}>{document.rejectionReason}</Text> : null}

      {document.status === "REVIEW_REQUIRED" ? (
        <Button label="Review Events" onPress={() => router.replace(`/(app)/documents/${document.id}/review`)} />
      ) : null}
      {isTerminal ? <Button label="Done" variant="secondary" onPress={() => router.replace("/(app)/dashboard")} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    padding: spacing.lg,
    alignItems: "center",
    justifyContent: "center",
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.background,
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
  status: {
    ...typography.body,
    color: colors.textMuted,
    textAlign: "center",
    marginBottom: spacing.lg,
  },
  reason: {
    ...typography.caption,
    color: colors.danger,
    textAlign: "center",
    marginBottom: spacing.lg,
  },
});
