import { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Button, colors, spacing, typography } from "@edubell/ui";
import type { Child } from "@edubell/shared-types";
import { apiClient } from "../../../src/api/client";

/// Manage Children (spec §39, screen 4). Re-fetches on every focus (rather
/// than once on mount) so returning from "Add Child" shows the new child
/// immediately without a manual pull-to-refresh.
export default function ChildrenListScreen() {
  const [children, setChildren] = useState<Child[]>([]);
  const [loading, setLoading] = useState(true);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    apiClient
      .get<Child[]>("/children")
      .then(setChildren)
      .finally(() => setLoading(false));
  }, []);

  useFocusEffect(load);

  async function handleRemove(childId: string) {
    setRemovingId(childId);
    try {
      await apiClient.delete(`/children/${childId}`);
      setChildren((current) => current.filter((c) => c.id !== childId));
    } finally {
      setRemovingId(null);
    }
  }

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={children}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={<Text style={styles.empty}>No children added yet.</Text>}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <View style={styles.cardInfo}>
              <Text style={styles.name}>
                {item.firstName} {item.lastName ?? ""}
              </Text>
              {item.grade ? <Text style={styles.meta}>{item.grade}</Text> : null}
            </View>
            <Button
              label="Remove"
              variant="secondary"
              loading={removingId === item.id}
              onPress={() => handleRemove(item.id)}
            />
          </View>
        )}
      />
      <View style={styles.addButtonRow}>
        <Button label="+ Add Child" onPress={() => router.push("/(app)/children/add")} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.background,
  },
  list: {
    padding: spacing.lg,
    gap: spacing.sm,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.surface,
    borderRadius: 8,
    padding: spacing.md,
  },
  cardInfo: {
    flex: 1,
  },
  name: {
    ...typography.heading,
    color: colors.text,
  },
  meta: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: spacing.xs,
  },
  empty: {
    ...typography.body,
    color: colors.textMuted,
    textAlign: "center",
    marginTop: spacing.xl,
  },
  addButtonRow: {
    padding: spacing.lg,
  },
});
