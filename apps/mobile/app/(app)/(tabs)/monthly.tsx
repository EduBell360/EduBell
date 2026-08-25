import { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { colors } from "@edubell/ui";
import type { AcademicEvent, Child } from "@edubell/shared-types";
import { apiClient } from "../../../src/api/client";
import { AddEventHeaderButton } from "../../../src/components/AddEventHeaderButton";
import { MonthPillSelector } from "../../../src/components/MonthPillSelector";
import { MonthlyPieView } from "../../../src/components/MonthlyPieView";
import { MonthGridCalendar } from "../../../src/components/MonthGridCalendar";
import { ScreenHeader } from "../../../src/components/ScreenHeader";
import { ViewModeToggle } from "../../../src/components/ViewModeToggle";
import { startOfMonth } from "../../../src/utils/month";

type ViewMode = "pie" | "grid";

/// Monthly View (spec wireframe, footer item ii) — merges what used to be
/// two separate tabs (Monthly (Pie) View and Calendar View) onto one page,
/// with a small icon toggle top-right (below the header) to flip between
/// them. Both renderings share the same fetch, month state, and month
/// selector, so switching views never loses the selected month or
/// re-fetches. Restyled to match the reference screenshots: a pale-mint
/// header band for both sub-views, a green header title, and — since the
/// two reference screenshots treat their content areas differently — the
/// mint background carries all the way down for Pie mode but the grid mode
/// reverts to the app's normal off-white content background.
export default function MonthlyViewScreen() {
  const [viewMode, setViewMode] = useState<ViewMode>("pie");
  const [monthAnchor, setMonthAnchor] = useState(() => startOfMonth(new Date()));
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

  return (
    <View style={styles.screen}>
      <View style={styles.headerBand}>
        <ScreenHeader
          title={viewMode === "grid" ? "Calendar View" : "Pie Chart View"}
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
          ]}
        />
        <MonthPillSelector monthAnchor={monthAnchor} onChange={setMonthAnchor} />
      </View>
      <View style={[styles.content, viewMode === "pie" ? styles.contentMint : styles.contentPlain]}>
        {loading ? (
          <View style={styles.centered}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.scroll}>
            {viewMode === "pie" ? (
              <MonthlyPieView
                monthAnchor={monthAnchor}
                events={events}
                children={children}
                onShowDetails={(date) => router.push({ pathname: "/(app)/(tabs)/list", params: { date } })}
              />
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
