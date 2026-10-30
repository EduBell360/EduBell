import { useCallback, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { colors } from "@edubell/ui";
import type { AcademicEvent } from "@edubell/shared-types";
import { apiClient } from "../../../src/api/client";
import { AddEventHeaderButton } from "../../../src/components/AddEventHeaderButton";
import { DateGroupedEventList } from "../../../src/components/DateGroupedEventList";
import { ScreenHeader } from "../../../src/components/ScreenHeader";
import { relevantDate } from "../../../src/utils/event-sort";
import { startOfDay } from "../../../src/utils/month";

/// History (spec wireframe, footer item iv) — past events in the same
/// date-grouped format as List View. "Past" is purely a client-side check
/// against the event's relevant date (EventStatus has no completed/past
/// concept — confirmed against packages/shared-types/src/enums.ts — and the
/// user explicitly confirmed "date has passed" as the definition). The
/// boundary is calendar-day (startOfDay), not the exact current instant, so
/// this is the exact complement of Timeline's "today and future" — an event
/// happening later today never counts as historic just because part of
/// today has already elapsed.
export default function HistoryScreen() {
  const [events, setEvents] = useState<AcademicEvent[]>([]);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      apiClient
        .get<AcademicEvent[]>("/events")
        .then(setEvents)
        .finally(() => setLoading(false));
    }, []),
  );

  const todayStart = startOfDay(new Date()).getTime();
  const past = events.filter((event) => {
    const date = relevantDate(event);
    return date !== null && date.getTime() < todayStart;
  });

  return (
    <View style={styles.screen}>
      <ScreenHeader title="History" mode="menu" trailing={<AddEventHeaderButton />} />
      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <DateGroupedEventList
          events={past}
          emptyIcon="time-outline"
          emptyText="No past events yet."
          fromPath="/(app)/(tabs)/history"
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
});
