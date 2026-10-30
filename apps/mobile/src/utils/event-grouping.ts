import { EventType, type AcademicEvent } from "@edubell/shared-types";
import { relevantDate } from "./event-sort";
import { isSameMonth, isoDateForDay, toIsoDate } from "./month";

export interface EventDateSection {
  title: string; // "YYYY-MM-DD"
  data: AcademicEvent[];
}

/// Shared by List View and History (both render the same date-grouped
/// agenda) — moved out of the old calendar.tsx screen so it isn't
/// duplicated between the two tabs. Events with no date are omitted, same
/// as the original Calendar screen's behavior.
export function groupEventsByDate(events: AcademicEvent[]): EventDateSection[] {
  const groups = new Map<string, AcademicEvent[]>();
  for (const event of events) {
    const date = relevantDate(event);
    if (!date) continue;
    // toIsoDate (local time), not toISOString (UTC) — an evening IST event
    // can land on the next UTC day, which previously grouped it under the
    // wrong date heading here and, in computeMonthBreakdown/eventsForDay
    // below, made the Calendar View grid highlight a day green while
    // tapping it showed no events (reported: "28th has no events but still
    // shows highlighted in green" — the grid used local getDate(), this and
    // eventsForDay used UTC, so the two disagreed on which day the event
    // was actually on).
    const key = toIsoDate(date);
    const existing = groups.get(key) ?? [];
    existing.push(event);
    groups.set(key, existing);
  }
  return Array.from(groups.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([title, data]) => ({ title, data }));
}

export interface DayBreakdown {
  total: number;
  byChild: Map<string, number>;
  /// Whether any event on this day is a HOLIDAY — MonthGridCalendar colors
  /// such days light red instead of the usual green "has events" fill.
  hasHoliday: boolean;
}

/// Per-day event counts for the current month anchor — backs both the
/// Monthly (Pie) View's ring dots/badges and the Calendar View's grid-cell
/// highlighting. Keyed by day-of-month (1-based).
export function computeMonthBreakdown(events: AcademicEvent[], monthAnchor: Date): Map<number, DayBreakdown> {
  const breakdown = new Map<number, DayBreakdown>();
  for (const event of events) {
    const date = relevantDate(event);
    if (!date || !isSameMonth(date, monthAnchor)) continue;
    const day = date.getDate();
    const entry = breakdown.get(day) ?? { total: 0, byChild: new Map<string, number>(), hasHoliday: false };
    entry.total += 1;
    // childId is only ever null for a PENDING_REVIEW candidate awaiting
    // assignment, which never reaches this general listing (findAllForAccount
    // excludes PENDING_REVIEW) — the fallback key is just to satisfy the
    // type, not an expected runtime case.
    const childKey = event.childId ?? "unassigned";
    entry.byChild.set(childKey, (entry.byChild.get(childKey) ?? 0) + 1);
    if (event.eventType === EventType.HOLIDAY) entry.hasHoliday = true;
    breakdown.set(day, entry);
  }
  return breakdown;
}

/// Events for one specific calendar day within a given month anchor — backs
/// both views' "selected date" center-circle/summary and the "Show details"
/// hand-off into List View.
export function eventsForDay(events: AcademicEvent[], monthAnchor: Date, day: number): AcademicEvent[] {
  const iso = isoDateForDay(monthAnchor, day);
  return events.filter((event) => {
    const date = relevantDate(event);
    return date && toIsoDate(date) === iso;
  });
}
