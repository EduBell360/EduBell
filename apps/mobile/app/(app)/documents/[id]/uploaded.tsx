import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Button, Card, colors, radius, spacing, typography } from "@edubell/ui";
import type { AcademicDocument } from "@edubell/shared-types";
import { apiClient } from "../../../../src/api/client";
import { ScreenHeader } from "../../../../src/components/ScreenHeader";

/// Async upload confirmation — replaces immediately dropping the
/// parent onto the polling Processing Status screen after upload/paste.
/// Fetches the document exactly once (just for the filename to show), then
/// never polls: the whole point of this screen is "you don't have to wait
/// here." Inbox (or the push notification once a document reaches
/// REVIEW_REQUIRED) is where the parent comes back to act on it.
export default function DocumentUploadedScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [document, setDocument] = useState<AcademicDocument | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    apiClient
      .get<AcademicDocument>(`/documents/${id}`)
      .then((result) => {
        if (!cancelled) setDocument(result);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Uploaded" mode="back" />
      <View style={styles.container}>
        <Card style={styles.card}>
          {loading ? (
            <ActivityIndicator color={colors.primary} style={styles.spinner} />
          ) : (
            <>
              {document ? (
                <Text style={styles.filename} numberOfLines={2}>
                  {document.originalFilename}
                </Text>
              ) : null}
              <View style={styles.statusIcon}>
                <Ionicons name="checkmark-circle-outline" size={28} color={colors.primary} />
              </View>
              <Text style={styles.title}>Uploaded!</Text>
              <Text style={styles.body}>
                We're reading this in the background — you'll get a notification (or can check Inbox anytime) once it's ready to review.
              </Text>
            </>
          )}
        </Card>

        <Button label="Go to Inbox" onPress={() => router.replace("/(app)/(tabs)/inbox")} />
        <Button label="Done" variant="secondary" onPress={() => router.replace("/(app)/(tabs)/list")} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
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
  spinner: {
    marginVertical: spacing.md,
  },
  filename: {
    ...typography.body,
    color: colors.textMuted,
    textAlign: "center",
    marginBottom: spacing.md,
  },
  statusIcon: {
    width: 56,
    height: 56,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  title: {
    ...typography.heading,
    color: colors.text,
    marginBottom: spacing.xs,
  },
  body: {
    ...typography.body,
    color: colors.textMuted,
    textAlign: "center",
  },
});
