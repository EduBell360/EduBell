import { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { colors } from "@edubell/ui";
import type { AcademicEvent, Child } from "@edubell/shared-types";
import { apiClient } from "../../../src/api/client";
import { AddEventHeaderButton } from "../../../src/components/AddEventHeaderButton";
import { MonthGridCalendar } from "../../../src/components/MonthGridCalendar";
import { MonthNavigator } from "../../../src/components/MonthNavigator";
import { ScreenHeader } from "../../../src/components/ScreenHeader";
import { startOfMonth } from "../../../src/utils/month";

/// Calendar View (spec wireframe, footer item iii) — a conventional
/// month-grid, distinct from List View's date-grouped agenda (which used to
/// live at this route name before the tab redesign). Unlike the Monthly
/// (Pie) View, tapping a day lists its events inline on this same screen
/// rather than handing off to List View — no "Show details" button here.
export default function CalendarViewScreen() {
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
      <ScreenHeader title="Calendar View" mode="menu" trailing={<AddEventHeaderButton />} />
      <MonthNavigator monthAnchor={monthAnchor} onChange={setMonthAnchor} />
      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          <MonthGridCalendar monthAnchor={monthAnchor} events={events} children={children} />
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
