import { useCallback, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { colors } from "@edubell/ui";
import type { AcademicEvent, Child } from "@edubell/shared-types";
import { apiClient } from "../../../src/api/client";
import { AddEventHeaderButton } from "../../../src/components/AddEventHeaderButton";
import { DateGroupedEventList } from "../../../src/components/DateGroupedEventList";
import { EventFilterBar } from "../../../src/components/EventFilterBar";
import { ScreenHeader } from "../../../src/components/ScreenHeader";
import { ALL_FILTERS, applyListFilters, type ListFilters } from "../../../src/utils/event-filters";

/// List View (spec wireframe, footer item i) — the default landing tab.
/// Renamed from the old flat "All Events" screen; its rendering is now the
/// old date-grouped Calendar agenda instead (the flat list is retired).
/// Chronological ascending order, auto-scrolled to the most recently added
/// event rather than sorted newest-first (explicit user instruction).
export default function ListViewScreen() {
  const params = useLocalSearchParams<{ date?: string }>();
  const [events, setEvents] = useState<AcademicEvent[]>([]);
  const [children, setChildren] = useState<Child[]>([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState<ListFilters>(ALL_FILTERS);

  // A date param arrives from the Monthly/Calendar views' "Show details"
  // hand-off — it always wins over whatever filter was active before.
  useFocusEffect(
    useCallback(() => {
      if (params.date) {
        setFilters((current) => (current.date === params.date ? current : { ...ALL_FILTERS, date: params.date! }));
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [params.date]),
  );

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      Promise.all([apiClient.get<AcademicEvent[]>("/events"), apiClient.get<Child[]>("/children")])
        .then(([eventsResult, childrenResult]) => {
          setEvents(eventsResult);
          setChildren(childrenResult);
        })
        .finally(() => setLoading(false));
    }, []),
  );

  const filtered = applyListFilters(events, filters);

  return (
    <View style={styles.screen}>
      <ScreenHeader title="List View" mode="menu" trailing={<AddEventHeaderButton />} />
      <EventFilterBar filters={filters} onChange={setFilters} children={children} />
      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <DateGroupedEventList
          events={filtered}
          emptyIcon="calendar-outline"
          emptyText="No events match these filters."
          scrollToNewest
          fromPath="/(app)/(tabs)/list"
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
