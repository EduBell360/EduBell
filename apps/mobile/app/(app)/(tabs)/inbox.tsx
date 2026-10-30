import { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { ScreenPlaceholder, colors, spacing } from "@edubell/ui";
import type { AcademicDocument } from "@edubell/shared-types";
import { apiClient } from "../../../src/api/client";
import { AddEventHeaderButton } from "../../../src/components/AddEventHeaderButton";
import { ScreenHeader } from "../../../src/components/ScreenHeader";
import { InboxDocumentRow } from "../../../src/components/InboxDocumentRow";

/// Inbox tab (async document processing feature) — every uploaded/pasted document, newest first, so
/// a parent who fired off an upload and walked away can check in anytime.
/// A full history (not just "needs attention"): a COMPLETED document still
/// shows here, just with a "reviewed" summary instead of an action. Opened
/// on-demand (refetch on focus), not polling — the async upload flow this
/// tab supports is exactly "you don't have to watch this happen live."
export default function InboxScreen() {
  const [documents, setDocuments] = useState<AcademicDocument[] | null>(null);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      apiClient
        .get<AcademicDocument[]>("/documents")
        .then(setDocuments)
        .finally(() => setLoading(false));
    }, []),
  );

  function handlePress(document: AcademicDocument) {
    const destination = document.status === "REVIEW_REQUIRED" ? "review" : "status";
    router.push(`/(app)/documents/${document.id}/${destination}`);
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Inbox" mode="menu" trailing={<AddEventHeaderButton />} />
      {loading && documents === null ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : !documents || documents.length === 0 ? (
        <ScreenPlaceholder title="Nothing here yet" note="Upload a circular or paste some text from Add Event — it'll show up here while it's processed." />
      ) : (
        <ScrollView contentContainerStyle={styles.container}>
          {documents.map((document) => (
            <InboxDocumentRow key={document.id} document={document} onPress={() => handlePress(document)} />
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
  },
  container: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
});
