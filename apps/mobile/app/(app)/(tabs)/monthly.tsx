import { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { colors } from "@edubell/ui";
import type { AcademicEvent, Child } from "@edubell/shared-types";
import { apiClient } from "../../../src/api/client";
import { AddEventHeaderButton } from "../../../src/components/AddEventHeaderButton";
import { MonthNavigator } from "../../../src/components/MonthNavigator";
import { MonthlyPieView } from "../../../src/components/MonthlyPieView";
import { ScreenHeader } from "../../../src/components/ScreenHeader";
import { startOfMonth } from "../../../src/utils/month";

/// Monthly (Pie) View (spec wireframe, footer item ii).
export default function MonthlyViewScreen() {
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
      <MonthNavigator monthAnchor={monthAnchor} onChange={setMonthAnchor} />
      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          <MonthlyPieView
            monthAnchor={monthAnchor}
            events={events}
            children={children}
            onShowDetails={(date) => router.push({ pathname: "/(app)/(tabs)/list", params: { date } })}
          />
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
