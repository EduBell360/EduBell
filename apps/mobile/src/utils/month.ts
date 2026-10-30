/// Plain-Date month arithmetic backing the Monthly (Pie) View and Calendar
/// View — no date library dependency, matching this repo's established
/// "no native date-picker dependency" convention (see EventForm.tsx).
/// A "month anchor" is always normalized to the 1st of its month at
/// midnight local time.

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export function addMonths(anchor: Date, delta: number): Date {
  return new Date(anchor.getFullYear(), anchor.getMonth() + delta, 1);
}

export function daysInMonth(anchor: Date): number {
  return new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate();
}

/// 0 (Sun) – 6 (Sat) for the 1st of the month — used by MonthGridCalendar to
/// pad leading blank cells.
export function firstWeekdayOfMonth(anchor: Date): number {
  return startOfMonth(anchor).getDay();
}

export function isoDateForDay(anchor: Date, day: number): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${anchor.getFullYear()}-${pad(anchor.getMonth() + 1)}-${pad(day)}`;
}

export function isSameMonth(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
}

export function isSameDay(a: Date, b: Date): boolean {
  return isSameMonth(a, b) && a.getDate() === b.getDate();
}

/// Midnight local time for the given date — the calendar-day boundary
/// History and Timeline split on ("today and future" vs. "historic"), so an
/// earlier-today event doesn't flip to "past" just because its time of day
/// has already elapsed.
export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function formatMonthYear(anchor: Date): string {
  return anchor.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

const MONTH_ABBREV = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEPT", "OCT", "NOV", "DEC"];

/// "SEPT 26" / "OCT 26" — MonthPillSelector's capsule label (spec: don't
/// show the year in full). formatMonthYear (full "September 2026") is kept
/// as the accessibility label for the same pill.
export function formatMonthYearCapsule(anchor: Date): string {
  return `${MONTH_ABBREV[anchor.getMonth()]} ${String(anchor.getFullYear()).slice(-2)}`;
}

export function formatDateLong(iso: string): string {
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

/// Full weekday name for a given month anchor + day-of-month — backs the
/// Pie View's center speech-bubble ("Tuesday").
export function formatWeekdayLong(anchor: Date, day: number): string {
  return new Date(anchor.getFullYear(), anchor.getMonth(), day).toLocaleDateString("en-IN", { weekday: "long" });
}

/// Full date with a long month name ("25 August 2026") — distinct from
/// formatDateLong's short month, to match the Pie View center bubble's
/// reference design.
export function formatFullDate(iso: string): string {
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
}

/// Sunday-start week (matches MonthGridCalendar's WEEKDAY_LABELS ordering)
/// — backs List View's "This Week" date-preset filter.
export function startOfWeek(date: Date): Date {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  result.setDate(result.getDate() - result.getDay());
  return result;
}

export function endOfWeek(date: Date): Date {
  const start = startOfWeek(date);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6, 23, 59, 59, 999);
  return end;
}

/// Monday-start week — deliberately separate from startOfWeek/endOfWeek
/// above (Sunday-start, tied to MonthGridCalendar's weekday layout and the
/// Timeline/List filter's "This Week" preset, which must keep behaving as
/// it always has). Home page's weekly digest is explicitly Monday-Sunday
/// per product spec, so it gets its own pair rather than changing shared
/// behavior elsewhere.
export function startOfWeekMonday(date: Date): Date {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = result.getDay(); // 0 (Sun) .. 6 (Sat)
  result.setDate(result.getDate() - ((day + 6) % 7)); // back up to Monday
  return result;
}

export function endOfWeekMonday(date: Date): Date {
  const start = startOfWeekMonday(date);
  return new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6, 23, 59, 59, 999);
}

const WEEKDAY_ABBREV = ["SUN", "MON", "TUE", "WED", "THURS", "FRI", "SAT"];

/// "WED" / "THURS" — Home page's per-event date badge (spec: day-of-week
/// only, not a full date, since every event shown is already within the
/// current week).
export function formatWeekdayAbbrev(date: Date): string {
  return WEEKDAY_ABBREV[date.getDay()];
}

/// Plain Date -> "YYYY-MM-DD", local time (not UTC via toISOString, which
/// would roll a late-evening local date to the next day). Shared by Add
/// Child and Edit Child when submitting DateOfBirthField's value.
export function toIsoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
