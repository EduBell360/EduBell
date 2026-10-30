import { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { colors } from "@edubell/ui";
import type { AcademicEvent, Child } from "@edubell/shared-types";
import { apiClient } from "../../../src/api/client";
import { AddEventHeaderButton } from "../../../src/components/AddEventHeaderButton";
import { ChildFilterCapsules } from "../../../src/components/ChildFilterCapsules";
import { DateGroupedEventList } from "../../../src/components/DateGroupedEventList";
import { EventFilterBar } from "../../../src/components/EventFilterBar";
import { MonthPillSelector } from "../../../src/components/MonthPillSelector";
import { MonthlyPieView } from "../../../src/components/MonthlyPieView";
import { MonthGridCalendar } from "../../../src/components/MonthGridCalendar";
import { ScreenHeader } from "../../../src/components/ScreenHeader";
import { ViewModeToggle } from "../../../src/components/ViewModeToggle";
import { ALL_FILTERS, applyListFilters, type ListFilters } from "../../../src/utils/event-filters";
import { relevantDate } from "../../../src/utils/event-sort";
import { startOfDay, startOfMonth, toIsoDate } from "../../../src/utils/month";

type ViewMode = "pie" | "grid" | "timeline";

/// Calendar tab (spec wireframe, footer item ii) — three lenses on the same
/// fetched events: Pie chart and Calendar grid (both month-scoped, sharing
/// monthAnchor/MonthPillSelector — see upcomingEvents below for why only
/// Timeline is filtered) and Timeline (relocated here from the old List
/// View landing tab — see (tabs)/list.tsx, now the Home digest instead).
/// Timeline deliberately does NOT share the month-pill scoping — per
/// explicit product decision it keeps its own all-time event list and full
/// Date/Type/Child filter bar exactly as List View's did, so it swaps
/// MonthPillSelector for EventFilterBar in the header band and renders
/// DateGroupedEventList directly. Restyled to match the reference
/// screenshots: a pale-mint header band for Pie/Grid, a green header title,
/// and — since the two reference screenshots treat their content areas
/// differently — the mint background carries all the way down for Pie mode
/// but Grid/Timeline revert to the app's normal off-white content
/// background.
///
/// Pie chart is hidden from the ViewModeToggle per explicit instruction
/// ("don't want the pie chart view to get displayed for now... keep code
/// as is in case I want to use it in future") — the "pie" branch of
/// ViewMode/rendering/state below is intentionally left in place, just
/// unreachable via the UI, so re-adding its toggle option later is a
/// one-line change.
const VALID_VIEW_MODES: ViewMode[] = ["timeline", "grid", "pie"];

export default function MonthlyViewScreen() {
  // A `view`/`month` query param arrives from Event Details' back arrow
  // (see MonthGridCalendar's `fromPath`) so returning here restores the
  // exact view/month the parent was on, instead of always resetting to the
  // tab's default (reported: "no way to come back to calendar view").
  const params = useLocalSearchParams<{ view?: string; month?: string }>();
  const initialViewMode: ViewMode = VALID_VIEW_MODES.includes(params.view as ViewMode) ? (params.view as ViewMode) : "timeline";
  const initialMonthAnchor = (() => {
    if (!params.month) return startOfMonth(new Date());
    const parsed = new Date(`${params.month}T00:00:00`);
    return Number.isNaN(parsed.getTime()) ? startOfMonth(new Date()) : startOfMonth(parsed);
  })();

  const [viewMode, setViewMode] = useState<ViewMode>(initialViewMode);
  const [monthAnchor, setMonthAnchor] = useState(initialMonthAnchor);
  const [selectedChildId, setSelectedChildId] = useState<string | null>(null);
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

  // Only Timeline (the all-time, non-month-scoped feed) is restricted to
  // current/future — History is the sole place to browse historic events in
  // an unbounded list. Pie/Grid are different: they're always bounded to
  // one specific month via MonthPillSelector, so navigating back to a past
  // month is itself the parent asking to see that month's events — filtering
  // those out left every past month's grid blank with no way to see what
  // was actually on it (reported: "September doesn't show any events
  // highlighted but History shows events for these earlier months"), even
  // though History could already show the exact same data. A null
  // relevant-date passes through upcomingEvents since it's neither past nor
  // future and every downstream view already ignores dateless events on its
  // own (grouping/breakdown logic keys off relevantDate).
  const todayStart = startOfDay(new Date()).getTime();
  const upcomingEvents = events.filter((event) => {
    const date = relevantDate(event);
    return date === null || date.getTime() >= todayStart;
  });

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
          backgroundColor={colors.primaryLight}
          trailing={<AddEventHeaderButton />}
        />
        <ViewModeToggle
          value={viewMode}
          onChange={setViewMode}
          options={[
            { value: "timeline", icon: "list-outline", activeIcon: "list", label: "Timeline view" },
            { value: "grid", icon: "calendar-outline", activeIcon: "calendar", label: "Calendar grid view" },
            // "pie" intentionally omitted — see file-level comment.
          ]}
        />
        {viewMode === "timeline" ? (
          <EventFilterBar filters={filters} onChange={setFilters} children={children} />
        ) : (
          <>
            {viewMode === "grid" ? (
              <ChildFilterCapsules children={children} selectedChildId={selectedChildId} onChange={setSelectedChildId} />
            ) : null}
            <MonthPillSelector monthAnchor={monthAnchor} onChange={setMonthAnchor} />
          </>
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
            events={applyListFilters(upcomingEvents, filters)}
            emptyIcon="calendar-outline"
            emptyText="No events match these filters."
            scrollToNewest
            fromPath="/(app)/(tabs)/monthly?view=timeline"
          />
        ) : (
          <ScrollView contentContainerStyle={styles.scroll}>
            {viewMode === "pie" ? (
              <MonthlyPieView monthAnchor={monthAnchor} events={events} children={children} />
            ) : (
              <MonthGridCalendar
                monthAnchor={monthAnchor}
                events={selectedChildId ? events.filter((event) => event.childId === selectedChildId) : events}
                children={children}
                fromPath={`/(app)/(tabs)/monthly?view=grid&month=${toIsoDate(monthAnchor)}`}
              />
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
