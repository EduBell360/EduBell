import type { AcademicEvent } from "@edubell/shared-types";

/// The single date that makes an event "upcoming" — startDateTime for
/// exams/PTMs/school events, deadline for assignments/projects that have no
/// fixed start time. Never both at once in practice, but startDateTime wins
/// if somehow set.
export function relevantDate(event: AcademicEvent): Date | null {
  const raw = event.startDateTime ?? event.deadline;
  if (!raw) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

/// Events with no date at all sort last (still shown — a parent added them
/// manually without a date on purpose) — everything else soonest-first.
export function upcomingFirst(events: AcademicEvent[]): AcademicEvent[] {
  return [...events].sort((a, b) => {
    const da = relevantDate(a);
    const db = relevantDate(b);
    if (!da && !db) return 0;
    if (!da) return 1;
    if (!db) return -1;
    return da.getTime() - db.getTime();
  });
}
