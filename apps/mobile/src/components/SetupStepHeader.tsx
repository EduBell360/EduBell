import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, spacing, typography } from "@edubell/ui";

export interface SetupStepHeaderProps {
  title: string;
}

/// Header for the mandatory setup screens — deliberately has neither a back
/// button nor a menu (hamburger) icon, unlike every other screen's
/// ScreenHeader: there is no way out of setup until it's complete, so
/// there's nothing for either icon to do.
///
/// Used to also show a "STEP n OF 2" line above the title, but the gate
/// (see (app)/_layout.tsx) smart-skips step 1 whenever a profile name is
/// already set (e.g. a returning test account) — which made the count look
/// wrong/random to a parent who lands straight on "step 2" without ever
/// having seen a "step 1". Removed per explicit instruction rather than
/// trying to renumber dynamically; add back only once there's a real fixed
/// step count that's always accurate.
export function SetupStepHeader({ title }: SetupStepHeaderProps) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.lg }]}>
      <Text style={styles.title}>{title}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
    backgroundColor: colors.primaryLight,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  title: {
    ...typography.title,
    color: colors.text,
    textAlign: "center",
  },
});
