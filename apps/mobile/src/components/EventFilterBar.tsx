import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, typography } from "@edubell/ui";
import type { Child } from "@edubell/shared-types";
import { FilterDropdown } from "./FilterDropdown";
import { ALL_EVENT_CATEGORY_OPTIONS } from "../utils/event-type-labels";
import { ALL_FILTERS, hasActiveFilters, type DatePreset, type ListFilters } from "../utils/event-filters";
import { formatDateLong } from "../utils/month";

const DATE_PRESET_OPTIONS: Array<{ value: DatePreset; label: string }> = [
  { value: "TODAY", label: "Today" },
  { value: "THIS_WEEK", label: "This Week" },
  { value: "THIS_MONTH", label: "This Month" },
  { value: "NEXT_MONTH", label: "Next Month" },
];

export interface EventFilterBarProps {
  filters: ListFilters;
  onChange: (filters: ListFilters) => void;
  children: Child[];
}

/// Timeline view's filter bar (spec: "filter on top to filter by date,
/// month, type of event, and child") — three dropdowns, each flex:1 so all
/// three fit on one line: Date (single-select preset: Today/This Week/This
/// Month/Next Month), Type (multi-select, all EventType values), Child
/// (multi-select, "All" when none selected). A `date` filter (set only via
/// the Monthly/Calendar views' "Show details" hand-off) takes over the
/// whole bar with a single clearable chip instead, since it's already
/// maximally specific.
export function EventFilterBar({ filters, onChange, children }: EventFilterBarProps) {
  if (filters.date) {
    return (
      <View style={styles.container}>
        <View style={styles.dateFilterRow}>
          <Ionicons name="calendar" size={16} color={colors.primary} />
          <Text style={styles.dateFilterLabel}>{formatDateLong(filters.date)}</Text>
          <Pressable accessibilityRole="button" onPress={() => onChange(ALL_FILTERS)} hitSlop={8}>
            <Ionicons name="close-circle" size={18} color={colors.textMuted} />
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.row}>
        <FilterDropdown
          label="Date"
          placeholder="All dates"
          flexGrow={1.3}
          options={DATE_PRESET_OPTIONS}
          selected={filters.datePreset ? [filters.datePreset] : []}
          onChange={(values) => onChange({ ...filters, datePreset: (values[0] as DatePreset | undefined) ?? null })}
        />
        <FilterDropdown
          label="Type"
          placeholder="All types"
          flexGrow={1.3}
          multiSelect
          options={ALL_EVENT_CATEGORY_OPTIONS}
          selected={filters.eventTypes}
          onChange={(values) => onChange({ ...filters, eventTypes: values })}
        />
        {children.length > 0 ? (
          <FilterDropdown
            label="Child"
            placeholder="All"
            multiSelect
            options={children.map((child) => ({ value: child.id, label: child.firstName }))}
            selected={filters.childIds}
            onChange={(values) => onChange({ ...filters, childIds: values })}
          />
        ) : null}
        {hasActiveFilters(filters) ? (
          <Pressable accessibilityRole="button" onPress={() => onChange(ALL_FILTERS)} style={styles.clearAll}>
            <Text style={styles.clearAllLabel}>Clear</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    // Tighter than the lg used elsewhere in this header band — the filter
    // row needs every bit of width it can get for "Date: All dates"/
    // "Type: All types" to fit without clipping (reported: "a lot of
    // unused space on both sides of filters, use it").
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  row: {
    flexDirection: "row",
    gap: spacing.xs,
    alignItems: "center",
  },
  clearAll: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.xs,
  },
  clearAllLabel: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: "700",
  },
  dateFilterRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    alignSelf: "flex-start",
    backgroundColor: colors.primaryLight,
    borderRadius: radius.pill,
    paddingVertical: spacing.xs + 2,
    paddingHorizontal: spacing.sm + 4,
    marginBottom: spacing.xs,
  },
  dateFilterLabel: {
    ...typography.caption,
    color: colors.primaryDark,
    fontWeight: "700",
  },
});
