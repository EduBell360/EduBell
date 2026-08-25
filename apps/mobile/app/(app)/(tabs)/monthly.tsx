import { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { colors } from "@edubell/ui";
import type { AcademicEvent, Child } from "@edubell/shared-types";
import { apiClient } from "../../../src/api/client";
import { AddEventHeaderButton } from "../../../src/components/AddEventHeaderButton";
import { MonthNavigator } from "../../../src/components/MonthNavigator";
import { MonthlyPieView } from "../../../src/components/MonthlyPieView";
import { MonthGridCalendar } from "../../../src/components/MonthGridCalendar";
import { ScreenHeader } from "../../../src/components/ScreenHeader";
import { ViewModeToggle } from "../../../src/components/ViewModeToggle";
import { startOfMonth } from "../../../src/utils/month";

type ViewMode = "pie" | "grid";

/// Monthly View (spec wireframe, footer item ii) — merges what used to be
/// two separate tabs (Monthly (Pie) View and Calendar View) onto one page,
/// per explicit user instruction, with a small icon toggle top-right (below
/// the header) to flip between them. Both renderings share the same fetch,
/// month state, and MonthNavigator, so switching views never loses the
/// selected month or re-fetches.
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
      <ScreenHeader title="Monthly View" mode="menu" trailing={<AddEventHeaderButton />} />
      <ViewModeToggle
        value={viewMode}
        onChange={setViewMode}
        options={[
          { value: "pie", icon: "pie-chart-outline", activeIcon: "pie-chart", label: "Pie chart view" },
          { value: "grid", icon: "calendar-outline", activeIcon: "calendar", label: "Calendar grid view" },
        ]}
      />
      <MonthNavigator monthAnchor={monthAnchor} onChange={setMonthAnchor} />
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
  scroll: {
    paddingBottom: 40,
  },
});
