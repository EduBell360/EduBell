const TIME_PATTERN = /(\d{1,2}):(\d{2})\s*(am|pm)?/i;

// D25 forbids the model/backend from ever guessing a *date* — this default
// is a different, much narrower thing: FamilyItem.dateStart is a bare
// calendar date (brief §11 schema has no per-item datetime), so a reminder
// lead-time window needs *some* time-of-day to anchor to when `time` wasn't
// stated or isn't parseable. A typical Indian school day's start is a
// reasonable, clearly-documented default — never surfaced to the parent as
// if it were the circular's own stated time.
const DEFAULT_HOUR = 8;

export function parseTimeOfDay(time: string | null): { hours: number; minutes: number } | null {
  if (!time) return null;
  const match = TIME_PATTERN.exec(time);
  if (!match) return null;

  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = match[3]?.toLowerCase();
  if (hours > 23 || minutes > 59) return null;

  if (meridiem === "pm" && hours < 12) hours += 12;
  if (meridiem === "am" && hours === 12) hours = 0;

  return { hours, minutes };
}

/// Combines a FamilyItem's date-only `dateStart` with its free-text `time`
/// (parsed best-effort) into one timestamp reminders/weekly-summary can
/// compare against — the closest equivalent to the old Event model's full
/// `startDateTime`/`deadline` DateTime columns.
export function effectiveDueAt(item: { dateStart: Date | null; time: string | null }): Date | null {
  if (!item.dateStart) return null;
  const at = new Date(item.dateStart);
  const parsed = parseTimeOfDay(item.time);
  if (parsed) {
    at.setHours(parsed.hours, parsed.minutes, 0, 0);
  } else {
    at.setHours(DEFAULT_HOUR, 0, 0, 0);
  }
  return at;
}
