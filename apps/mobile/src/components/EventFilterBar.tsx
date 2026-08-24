import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, shadow, spacing, typography } from "@edubell/ui";
import type { Child } from "@edubell/shared-types";
import { ALL_EVENT_CATEGORY_OPTIONS, eventTypeLabel } from "../utils/event-type-labels";
import { ALL_FILTERS, hasActiveFilters, type ListFilters } from "../utils/event-filters";
import { addMonths, formatDateLong, formatMonthYear, startOfMonth } from "../utils/month";

export interface EventFilterBarProps {
  filters: ListFilters;
  onChange: (filters: ListFilters) => void;
  children: Child[];
}

/// List View's filter bar (spec: "filter on top to filter by date, month,
/// type of event, and child"). A `date` filter (set only via the Monthly/
/// Calendar views' "Show details" hand-off) takes over the whole bar with a
/// single clearable chip, since it's already maximally specific.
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
      <View style={styles.monthRow}>
        <Chip
          label={filters.monthAnchor ? formatMonthYear(filters.monthAnchor) : "All time"}
          selected={Boolean(filters.monthAnchor)}
          onPress={() => onChange({ ...filters, monthAnchor: filters.monthAnchor ? null : startOfMonth(new Date()) })}
        />
        {filters.monthAnchor ? (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous month"
              hitSlop={8}
              onPress={() => onChange({ ...filters, monthAnchor: addMonths(filters.monthAnchor!, -1) })}
            >
              <Ionicons name="chevron-back" size={18} color={colors.text} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Next month"
              hitSlop={8}
              onPress={() => onChange({ ...filters, monthAnchor: addMonths(filters.monthAnchor!, 1) })}
            >
              <Ionicons name="chevron-forward" size={18} color={colors.text} />
            </Pressable>
          </>
        ) : null}
        {hasActiveFilters(filters) ? (
          <Pressable accessibilityRole="button" onPress={() => onChange(ALL_FILTERS)} style={styles.clearAll}>
            <Text style={styles.clearAllLabel}>Clear</Text>
          </Pressable>
        ) : null}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        <Chip label="All Types" selected={!filters.eventType} onPress={() => onChange({ ...filters, eventType: null })} />
        {ALL_EVENT_CATEGORY_OPTIONS.map((option) => (
          <Chip
            key={option.value}
            label={eventTypeLabel(option.value)}
            selected={filters.eventType === option.value}
            onPress={() => onChange({ ...filters, eventType: option.value })}
          />
        ))}
      </ScrollView>

      {children.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          <Chip label="All Children" selected={!filters.childId} onPress={() => onChange({ ...filters, childId: null })} />
          {children.map((child) => (
            <Chip
              key={child.id}
              label={child.firstName}
              selected={filters.childId === child.id}
              onPress={() => onChange({ ...filters, childId: child.id })}
            />
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      <Text style={[styles.chipLabel, selected && styles.chipLabelSelected]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.xs,
  },
  monthRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: spacing.xxs,
  },
  clearAll: {
    marginLeft: "auto",
  },
  clearAllLabel: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: "700",
  },
  chipRow: {
    gap: spacing.xs,
    paddingBottom: spacing.xs,
  },
  chip: {
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    paddingVertical: spacing.xs + 2,
    paddingHorizontal: spacing.sm + 4,
  },
  chipSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
    ...shadow.card,
  },
  chipLabel: {
    ...typography.caption,
    color: colors.text,
    fontWeight: "600",
  },
  chipLabelSelected: {
    color: colors.primaryText,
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
