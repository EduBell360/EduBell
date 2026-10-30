import type { AcademicEvent } from "@edubell/shared-types";
import { relevantDate } from "./event-sort";
import { addMonths, endOfWeek, isSameDay, isSameMonth, startOfMonth, startOfWeek, toIsoDate } from "./month";

export type DatePreset = "TODAY" | "THIS_WEEK" | "THIS_MONTH" | "NEXT_MONTH";

/// List View's filter bar state. `date` (an exact "YYYY-MM-DD") only ever
/// arrives from the Monthly/Calendar views' "Show details" hand-off and
/// wins over `datePreset` when both are set. `eventTypes`/`childIds` are
/// multi-select — an empty array means "no restriction", not "match none".
export interface ListFilters {
  datePreset: DatePreset | null;
  date: string | null;
  eventTypes: string[];
  childIds: string[];
}

export const ALL_FILTERS: ListFilters = { datePreset: null, date: null, eventTypes: [], childIds: [] };

export function hasActiveFilters(filters: ListFilters): boolean {
  return Boolean(filters.datePreset || filters.date || filters.eventTypes.length > 0 || filters.childIds.length > 0);
}

export function applyListFilters(events: AcademicEvent[], filters: ListFilters): AcademicEvent[] {
  const now = new Date();
  const weekStart = startOfWeek(now);
  const weekEnd = endOfWeek(now);

  return events.filter((event) => {
    if (filters.eventTypes.length > 0 && !filters.eventTypes.includes(event.eventType)) return false;
    // childId is only ever null for a PENDING_REVIEW candidate awaiting
    // assignment, which never reaches this general listing in the first
    // place (findAllForAccount excludes PENDING_REVIEW) — the null check is
    // just to satisfy the type, not an expected runtime case.
    if (filters.childIds.length > 0 && (event.childId === null || !filters.childIds.includes(event.childId))) return false;

    const date = relevantDate(event);
    if (filters.date) {
      // toIsoDate (local), not toISOString (UTC) — filters.date itself is
      // built locally (isoDateForDay, from Calendar/Monthly's "Show
      // details" hand-off), so comparing it against a UTC-sliced date could
      // miss an evening IST event that UTC has already rolled to the next
      // day (same bug class as event-grouping.ts's groupEventsByDate/
      // eventsForDay).
      return date !== null && toIsoDate(date) === filters.date;
    }
    if (filters.datePreset === "TODAY") {
      return date !== null && isSameDay(date, now);
    }
    if (filters.datePreset === "THIS_WEEK") {
      return date !== null && date >= weekStart && date <= weekEnd;
    }
    if (filters.datePreset === "THIS_MONTH") {
      return date !== null && isSameMonth(date, now);
    }
    if (filters.datePreset === "NEXT_MONTH") {
      return date !== null && isSameMonth(date, addMonths(startOfMonth(now), 1));
    }
    return true;
  });
}
