import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, spacing, typography } from "@edubell/ui";

export interface SetupStepHeaderProps {
  title: string;
  step: number;
  totalSteps: number;
}

/// Header for the mandatory setup screens — deliberately has neither a back
/// button nor a menu (hamburger) icon, unlike every other screen's
/// ScreenHeader: there is no way out of setup until it's complete, so
/// there's nothing for either icon to do.
export function SetupStepHeader({ title, step, totalSteps }: SetupStepHeaderProps) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.lg }]}>
      <Text style={styles.step}>
        STEP {step} OF {totalSteps}
      </Text>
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
  step: {
    ...typography.overline,
    color: colors.primary,
    marginBottom: spacing.xxs,
  },
  title: {
    ...typography.title,
    color: colors.text,
    textAlign: "center",
  },
});
