import { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, typography } from "@edubell/ui";
import type { Account, AcademicEvent, Child } from "@edubell/shared-types";
import { apiClient } from "../../../src/api/client";
import { AddEventHeaderButton } from "../../../src/components/AddEventHeaderButton";
import { ScreenHeader } from "../../../src/components/ScreenHeader";
import { WeekEventCard } from "../../../src/components/WeekEventCard";
import { relevantDate, upcomingFirst } from "../../../src/utils/event-sort";
import { endOfWeekMonday, startOfWeekMonday } from "../../../src/utils/month";

/// Home (spec: the landing tab) — a weekly digest, not a full event list
/// (the old flat/timeline rendering that used to live here moved into the
/// Calendar tab as its own "Timeline" view — see monthly.tsx). Shows the
/// parent's first name and every applicable child's events for the current
/// Monday-Sunday week only.
export default function HomeScreen() {
  const [profile, setProfile] = useState<Account | null>(null);
  const [events, setEvents] = useState<AcademicEvent[]>([]);
  const [children, setChildren] = useState<Child[]>([]);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      Promise.all([
        apiClient.get<Account>("/parents/me"),
        apiClient.get<AcademicEvent[]>("/events"),
        apiClient.get<Child[]>("/children"),
      ])
        .then(([profileResult, eventsResult, childrenResult]) => {
          setProfile(profileResult);
          setEvents(eventsResult);
          setChildren(childrenResult);
        })
        .finally(() => setLoading(false));
    }, []),
  );

  const weekStart = startOfWeekMonday(new Date());
  const weekEnd = endOfWeekMonday(new Date());
  const thisWeek = upcomingFirst(
    events.filter((event) => {
      const date = relevantDate(event);
      return date !== null && date >= weekStart && date <= weekEnd;
    }),
  );
  const firstName = profile?.displayName?.trim().split(" ")[0] || "Parent";
  const subheading =
    thisWeek.length > 0
      ? "Here’s what you need to know this week."
      : "You do not have any events for this week. Start adding/uploading events!";

  return (
    <View style={styles.screen}>
      <ScreenHeader title="EduBell 360" mode="menu" trailing={<AddEventHeaderButton />} />
      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={thisWeek}
          keyExtractor={(event) => event.id}
          contentContainerStyle={styles.content}
          ListHeaderComponent={
            <View style={styles.heading}>
              <Text style={styles.welcome}>Welcome {firstName}!</Text>
              <Text style={styles.subheading}>{subheading}</Text>
            </View>
          }
          renderItem={({ item }) => (
            <WeekEventCard
              event={item}
              childName={children.find((child) => child.id === item.childId)?.firstName ?? ""}
              onPress={() => router.push({ pathname: `/(app)/events/${item.id}`, params: { from: "/(app)/(tabs)/list" } })}
            />
          )}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="happy-outline" size={32} color={colors.textMuted} />
            </View>
          }
        />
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
  content: {
    padding: spacing.lg,
  },
  heading: {
    marginBottom: spacing.lg,
  },
  welcome: {
    ...typography.title,
    color: colors.text,
  },
  subheading: {
    ...typography.body,
    color: colors.textMuted,
    marginTop: spacing.xs,
  },
  empty: {
    alignItems: "center",
    marginTop: spacing.xl,
    gap: spacing.sm,
  },
});
