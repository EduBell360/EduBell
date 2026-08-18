/// Combines an AI-extracted date ("2026-03-14") with an optional time
/// ("09:00") into a Date, or null if unparseable/absent — never throws, so a
/// malformed AI-provided date degrades a single field rather than the whole
/// candidate (Business Rule 5: AI is never the final authority).
export function combineDateAndTime(date: string | null | undefined, time: string | null | undefined): Date | null {
  if (!date) return null;
  const iso = time ? `${date}T${time}:00` : `${date}T00:00:00`;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function parseDateOnly(value: string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}
