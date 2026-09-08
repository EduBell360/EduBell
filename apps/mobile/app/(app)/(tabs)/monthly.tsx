import { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { colors } from "@edubell/ui";
import type { AcademicEvent, Child } from "@edubell/shared-types";
import { apiClient } from "../../../src/api/client";
import { AddEventHeaderButton } from "../../../src/components/AddEventHeaderButton";
import { DateGroupedEventList } from "../../../src/components/DateGroupedEventList";
import { EventFilterBar } from "../../../src/components/EventFilterBar";
import { MonthPillSelector } from "../../../src/components/MonthPillSelector";
import { MonthlyPieView } from "../../../src/components/MonthlyPieView";
import { MonthGridCalendar } from "../../../src/components/MonthGridCalendar";
import { ScreenHeader } from "../../../src/components/ScreenHeader";
import { ViewModeToggle } from "../../../src/components/ViewModeToggle";
import { ALL_FILTERS, applyListFilters, type ListFilters } from "../../../src/utils/event-filters";
import { startOfMonth } from "../../../src/utils/month";

type ViewMode = "pie" | "grid" | "timeline";

/// Calendar tab (spec wireframe, footer item ii) — three lenses on the same
/// fetched events: Pie chart and Calendar grid (both month-scoped, sharing
/// monthAnchor/MonthPillSelector) and Timeline (relocated here from the old
/// List View landing tab — see (tabs)/list.tsx, now the Home digest
/// instead). Timeline deliberately does NOT share the month-pill scoping —
/// per explicit product decision it keeps its own all-time event list and
/// full Date/Type/Child filter bar exactly as List View's did, so it swaps
/// MonthPillSelector for EventFilterBar in the header band and renders
/// DateGroupedEventList directly. Restyled to match the reference
/// screenshots: a pale-mint header band for Pie/Grid, a green header title,
/// and — since the two reference screenshots treat their content areas
/// differently — the mint background carries all the way down for Pie mode
/// but Grid/Timeline revert to the app's normal off-white content
/// background.
export default function MonthlyViewScreen() {
  const [viewMode, setViewMode] = useState<ViewMode>("pie");
  const [monthAnchor, setMonthAnchor] = useState(() => startOfMonth(new Date()));
  const [filters, setFilters] = useState<ListFilters>(ALL_FILTERS);
  const [events, setEvents] = useState<AcademicEvent[]>([]);
  const [children, setChildren] = useState<Child[]>([]);
  const [loading, setLoading] = useState(true);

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

  const titles: Record<ViewMode, string> = {
    timeline: "Timeline View",
    grid: "Calendar View",
    pie: "Pie Chart View",
  };

  return (
    <View style={styles.screen}>
      <View style={styles.headerBand}>
        <ScreenHeader
          title={titles[viewMode]}
          mode="menu"
          titleColor={colors.primary}
          backgroundColor={colors.primaryLight}
          trailing={<AddEventHeaderButton />}
        />
        <ViewModeToggle
          value={viewMode}
          onChange={setViewMode}
          options={[
            { value: "pie", icon: "pie-chart-outline", activeIcon: "pie-chart", label: "Pie chart view" },
            { value: "grid", icon: "calendar-outline", activeIcon: "calendar", label: "Calendar grid view" },
            { value: "timeline", icon: "list-outline", activeIcon: "list", label: "Timeline view" },
          ]}
        />
        {viewMode === "timeline" ? (
          <EventFilterBar filters={filters} onChange={setFilters} children={children} />
        ) : (
          <MonthPillSelector monthAnchor={monthAnchor} onChange={setMonthAnchor} />
        )}
      </View>
      <View style={[styles.content, viewMode === "pie" ? styles.contentMint : styles.contentPlain]}>
        {loading ? (
          <View style={styles.centered}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : viewMode === "timeline" ? (
          // DateGroupedEventList renders its own FlatList — kept outside the
          // ScrollView used by Pie/Grid below to avoid nesting a FlatList
          // inside a ScrollView (same reason List View never did either).
          <DateGroupedEventList
            events={applyListFilters(events, filters)}
            emptyIcon="calendar-outline"
            emptyText="No events match these filters."
            scrollToNewest
            fromPath="/(app)/(tabs)/monthly"
          />
        ) : (
          <ScrollView contentContainerStyle={styles.scroll}>
            {viewMode === "pie" ? (
              <MonthlyPieView monthAnchor={monthAnchor} events={events} children={children} />
            ) : (
              <MonthGridCalendar monthAnchor={monthAnchor} events={events} children={children} />
            )}
          </ScrollView>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  headerBand: {
    backgroundColor: colors.primaryLight,
  },
  content: {
    flex: 1,
  },
  contentMint: {
    backgroundColor: colors.primaryLight,
  },
  contentPlain: {
    backgroundColor: colors.background,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  scroll: {
    paddingBottom: 40,
  },
});
