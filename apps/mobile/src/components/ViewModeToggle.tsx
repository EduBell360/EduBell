import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing } from "@edubell/ui";

export interface ViewModeOption<T extends string> {
  value: T;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon?: keyof typeof Ionicons.glyphMap;
  label: string;
}

export interface ViewModeToggleProps<T extends string> {
  options: ViewModeOption<T>[];
  value: T;
  onChange: (value: T) => void;
}

/// A small icon-pair segmented switch, top-right under the header —
/// flips between two renderings of the same underlying month data (Pie /
/// Calendar) without navigating away or losing the selected month.
export function ViewModeToggle<T extends string>({ options, value, onChange }: ViewModeToggleProps<T>) {
  return (
    <View style={styles.container}>
      {options.map((option) => {
        const isActive = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityState={{ selected: isActive }}
            accessibilityLabel={option.label}
            onPress={() => onChange(option.value)}
            style={[styles.button, isActive && styles.buttonActive]}
          >
            <Ionicons
              name={isActive ? (option.activeIcon ?? option.icon) : option.icon}
              size={20}
              color={isActive ? colors.primaryText : colors.textMuted}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignSelf: "flex-end",
    gap: spacing.xs,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  button: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  buttonActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
});
