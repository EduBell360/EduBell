import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, colors, radius, shadow, spacing, typography } from "@edubell/ui";

export interface DropdownOption {
  value: string;
  label: string;
}

export interface FilterDropdownProps {
  label: string;
  placeholder: string;
  options: DropdownOption[];
  selected: string[];
  multiSelect?: boolean;
  onChange: (selected: string[]) => void;
  /// Share of the filter row's width relative to its siblings (default 1,
  /// i.e. an even split). EventFilterBar gives Date/Type a larger share
  /// than Child — "Date: All dates"/"Type: All types" were clipping
  /// mid-word at an even 1/3 (or 1/4, with Child and Clear both present)
  /// split (reported: "all filters have text that is half cut").
  flexGrow?: number;
}

/// A tappable filter chip that opens a bottom-sheet list of options — single
/// -select (date preset) applies and closes immediately on tap; multi
/// -select (event type, child) accumulates in a draft until "Apply", with a
/// "Select All" link above the list (event type has the most options of
/// any filter, so picking them all one-by-one was tedious). No native
/// picker/dropdown dependency, matching this repo's plain-RN-controls
/// convention for form inputs.
export function FilterDropdown({ label, placeholder, options, selected, multiSelect = false, onChange, flexGrow = 1 }: FilterDropdownProps) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>(selected);

  function openSheet() {
    setDraft(selected);
    setOpen(true);
  }

  function toggle(value: string) {
    if (!multiSelect) {
      onChange([value]);
      setOpen(false);
      return;
    }
    setDraft((current) => (current.includes(value) ? current.filter((v) => v !== value) : [...current, value]));
  }

  function apply() {
    onChange(draft);
    setOpen(false);
  }

  function clear() {
    onChange([]);
    setOpen(false);
  }

  function selectAll() {
    setDraft(options.map((option) => option.value));
  }

  const buttonLabel =
    selected.length === 0
      ? placeholder
      : selected.length === 1
        ? (options.find((o) => o.value === selected[0])?.label ?? placeholder)
        : `${selected.length} selected`;

  return (
    <>
      <Pressable accessibilityRole="button" onPress={openSheet} style={[styles.button, { flexGrow }, selected.length > 0 && styles.buttonActive]}>
        <Text style={[styles.buttonLabel, selected.length > 0 && styles.buttonLabelActive]} numberOfLines={1}>
          {label}: {buttonLabel}
        </Text>
        <Ionicons name="chevron-down" size={14} color={selected.length > 0 ? colors.primaryText : colors.textMuted} />
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} accessibilityLabel={`Close ${label} filter`}>
          <Pressable style={[styles.sheet, { paddingBottom: insets.bottom + spacing.md }]} onPress={(event) => event.stopPropagation()}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{label}</Text>
              <Pressable onPress={() => setOpen(false)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Close">
                <Ionicons name="close" size={22} color={colors.textMuted} />
              </Pressable>
            </View>

            {multiSelect ? (
              <Pressable onPress={selectAll} accessibilityRole="button" style={styles.selectAllRow}>
                <Text style={styles.selectAllLabel}>Select All</Text>
              </Pressable>
            ) : null}

            <ScrollView style={styles.optionsList}>
              {options.map((option) => {
                const isSelected = multiSelect ? draft.includes(option.value) : selected[0] === option.value;
                return (
                  <Pressable
                    key={option.value}
                    style={styles.optionRow}
                    onPress={() => toggle(option.value)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                  >
                    <Ionicons
                      name={
                        multiSelect
                          ? isSelected
                            ? "checkbox"
                            : "square-outline"
                          : isSelected
                            ? "radio-button-on"
                            : "radio-button-off"
                      }
                      size={20}
                      color={isSelected ? colors.primary : colors.textMuted}
                    />
                    <Text style={styles.optionLabel}>{option.label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <View style={styles.sheetFooter}>
              <Button label="Clear" variant="ghost" onPress={clear} />
              {multiSelect ? <Button label="Apply" onPress={apply} /> : null}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xxs,
    // flexBasis:0 + flexShrink:1 (flexGrow set inline per-instance) so
    // EventFilterBar's dropdowns share the row by their relative flexGrow
    // weight rather than their content width, and still fit on one line
    // instead of wrapping.
    flexBasis: 0,
    flexShrink: 1,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    paddingVertical: spacing.xs + 2,
    paddingHorizontal: spacing.sm,
  },
  buttonActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
    ...shadow.card,
  },
  buttonLabel: {
    ...typography.caption,
    color: colors.text,
    fontWeight: "600",
    flexShrink: 1,
  },
  buttonLabelActive: {
    color: colors.primaryText,
  },
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg,
    maxHeight: "70%",
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.sm,
  },
  sheetTitle: {
    ...typography.heading,
    color: colors.text,
  },
  selectAllRow: {
    alignSelf: "flex-end",
    paddingVertical: spacing.xs,
  },
  selectAllLabel: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: "700",
  },
  optionsList: {
    flexGrow: 0,
  },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.sm + 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  optionLabel: {
    ...typography.body,
    color: colors.text,
  },
  sheetFooter: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: spacing.sm,
    paddingTop: spacing.md,
  },
});
