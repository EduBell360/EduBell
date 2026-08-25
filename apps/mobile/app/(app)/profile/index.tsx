import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Avatar, Card, colors, radius, shadow, spacing, typography } from "@edubell/ui";
import type { Account, Child } from "@edubell/shared-types";
import { apiClient } from "../../../src/api/client";
import { ScreenHeader } from "../../../src/components/ScreenHeader";

/// Profile & Child Management — merges the old Settings screen's
/// profile-display card (avatar/name/phone) with the old standalone
/// Children list/add/delete screen, per the user's explicit navigation
/// redesign instructions. Logout and Delete account are deliberately not
/// here: Logout stays in the drawer, Delete account moved to the (now
/// trimmed) Settings screen. Tapping a child row opens Edit Child; the
/// trash button removes it after an explicit confirmation (previously
/// deleted immediately on tap, with no way to correct a mis-tap, and
/// tapping the row itself did nothing at all). Tapping the profile card
/// itself opens Edit Profile — previously the card was read-only with no
/// way to change a parent's own display name/email at all.
export default function ProfileScreen() {
  const [profile, setProfile] = useState<Account | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [children, setChildren] = useState<Child[]>([]);
  const [loadingChildren, setLoadingChildren] = useState(true);
  const [removingId, setRemovingId] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      setLoadingProfile(true);
      apiClient
        .get<Account>("/parents/me")
        .then(setProfile)
        .finally(() => setLoadingProfile(false));
    }, []),
  );

  const loadChildren = useCallback(() => {
    setLoadingChildren(true);
    apiClient
      .get<Child[]>("/children")
      .then(setChildren)
      .finally(() => setLoadingChildren(false));
  }, []);

  useFocusEffect(loadChildren);

  function confirmRemove(childId: string, fullName: string) {
    Alert.alert(
      "Remove this child?",
      `This removes ${fullName} and their event history from EduBell. This can't be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Remove", style: "destructive", onPress: () => handleRemove(childId) },
      ],
    );
  }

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
      <ScreenHeader title="Profile" mode="menu" />
      <FlatList
        data={children}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <>
            {loadingProfile ? (
              <ActivityIndicator color={colors.primary} style={styles.profileSpinner} />
            ) : profile ? (
              <Card style={styles.profileCard} onPress={() => router.push("/(app)/profile/edit")}>
                {/* Initials are derived from the same "Parent" fallback shown
                    below, never the raw phone number — a bare phone number
                    (e.g. "+919876543210") would otherwise produce "+" as the
                    initial, which reads as a stray icon rather than a name. */}
                <Avatar name={profile.displayName ?? "Parent"} size={56} />
                <View style={styles.profileInfo}>
                  <Text style={styles.name}>{profile.displayName ?? "Parent"}</Text>
                  <Text style={styles.phone}>{profile.phoneNumber}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </Card>
            ) : (
              <Text style={styles.value}>Couldn't load your profile.</Text>
            )}
            <Text style={styles.sectionTitle}>Children</Text>
          </>
        }
        ListEmptyComponent={
          loadingChildren ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <View style={styles.empty}>
              <Ionicons name="people-outline" size={32} color={colors.textMuted} />
              <Text style={styles.emptyText}>No children added yet.</Text>
            </View>
          )
        }
        renderItem={({ item }) => {
          const fullName = `${item.firstName} ${item.lastName ?? ""}`.trim();
          return (
            <Card style={styles.card} onPress={() => router.push(`/(app)/children/${item.id}/edit`)}>
              <Avatar name={fullName} />
              <View style={styles.cardInfo}>
                <Text style={styles.childName}>{fullName}</Text>
                {item.grade ? <Text style={styles.meta}>{item.grade}</Text> : null}
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove ${fullName}`}
                onPress={() => confirmRemove(item.id, fullName)}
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
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </Card>
          );
        }}
      />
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
  list: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl + 56,
    gap: spacing.sm,
  },
  profileSpinner: {
    marginBottom: spacing.lg,
  },
  profileCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  profileInfo: {
    flex: 1,
  },
  name: {
    ...typography.heading,
    color: colors.text,
  },
  phone: {
    ...typography.body,
    color: colors.textMuted,
    marginTop: 2,
  },
  value: {
    ...typography.body,
    color: colors.text,
    marginBottom: spacing.lg,
  },
  sectionTitle: {
    ...typography.heading,
    color: colors.text,
    marginBottom: spacing.sm,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm + 2,
  },
  cardInfo: {
    flex: 1,
  },
  childName: {
    ...typography.bodyBold,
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
