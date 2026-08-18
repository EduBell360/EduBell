import { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Avatar, Card, colors, radius, shadow, spacing, typography } from "@edubell/ui";
import type { Child } from "@edubell/shared-types";
import { apiClient } from "../../../src/api/client";
import { ScreenHeader } from "../../../src/components/ScreenHeader";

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

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Manage Children" mode="menu" />
      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={children}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="people-outline" size={32} color={colors.textMuted} />
              <Text style={styles.emptyText}>No children added yet.</Text>
            </View>
          }
          renderItem={({ item }) => {
            const fullName = `${item.firstName} ${item.lastName ?? ""}`.trim();
            return (
              <Card style={styles.card}>
                <Avatar name={fullName} />
                <View style={styles.cardInfo}>
                  <Text style={styles.name}>{fullName}</Text>
                  {item.grade ? <Text style={styles.meta}>{item.grade}</Text> : null}
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${fullName}`}
                  onPress={() => handleRemove(item.id)}
                  disabled={removingId === item.id}
                  hitSlop={8}
                  style={styles.removeButton}
                >
                  {removingId === item.id ? (
                    <ActivityIndicator size="small" color={colors.danger} />
                  ) : (
                    <Ionicons name="trash-outline" size={20} color={colors.danger} />
                  )}
                </Pressable>
              </Card>
            );
          }}
        />
      )}
      <Pressable
        style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}
        accessibilityRole="button"
        accessibilityLabel="Add Child"
        onPress={() => router.push("/(app)/children/add")}
      >
        <Ionicons name="add" size={28} color={colors.primaryText} />
      </Pressable>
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
  list: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl + 56,
    gap: spacing.sm,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm + 2,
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
    marginTop: 2,
  },
  removeButton: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.dangerLight,
  },
  empty: {
    alignItems: "center",
    paddingVertical: spacing.xl,
    gap: spacing.sm,
  },
  emptyText: {
    ...typography.body,
    color: colors.textMuted,
  },
  fab: {
    position: "absolute",
    right: spacing.lg,
    bottom: spacing.lg,
    width: 56,
    height: 56,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    ...shadow.raised,
  },
  fabPressed: {
    opacity: 0.9,
  },
});
