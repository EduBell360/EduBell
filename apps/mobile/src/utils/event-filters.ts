import type { AcademicEvent } from "@edubell/shared-types";
import { relevantDate } from "./event-sort";
import { isSameMonth } from "./month";

/// List View's filter bar state — every field null means "no restriction".
/// `date` (an exact "YYYY-MM-DD") wins over `monthAnchor` when both are set,
/// since it only ever arrives from the Monthly/Calendar views' "Show
/// details" hand-off (see MonthlyPieView/MonthGridCalendar's onShowDetails).
export interface ListFilters {
  monthAnchor: Date | null;
  date: string | null;
  eventType: string | null;
  childId: string | null;
}

export const ALL_FILTERS: ListFilters = { monthAnchor: null, date: null, eventType: null, childId: null };

export function hasActiveFilters(filters: ListFilters): boolean {
  return Boolean(filters.monthAnchor || filters.date || filters.eventType || filters.childId);
}

export function applyListFilters(events: AcademicEvent[], filters: ListFilters): AcademicEvent[] {
  return events.filter((event) => {
    if (filters.eventType && event.eventType !== filters.eventType) return false;
    if (filters.childId && event.childId !== filters.childId) return false;

    const date = relevantDate(event);
    if (filters.date) {
      return date !== null && date.toISOString().slice(0, 10) === filters.date;
    }
    if (filters.monthAnchor) {
      return date !== null && isSameMonth(date, filters.monthAnchor);
    }
    return true;
  });
}
