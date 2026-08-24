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

export function formatMonthYear(anchor: Date): string {
  return anchor.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

export function formatDateLong(iso: string): string {
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}
