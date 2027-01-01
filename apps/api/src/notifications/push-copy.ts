import { parseTimeOfDay } from "./due-at";

const IST_ISO_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" });
const DAY_MS = 24 * 60 * 60 * 1000;

/// "Due tomorrow, 9:30 AM · Aarav": everything a parent needs to read on the
/// lock screen. Only ever states a time the circular itself gave, so the
/// default hour due-at.ts schedules with never appears here.
export function reminderBody(item: { itemType: string; dateStart: Date | null; time: string | null }, childName: string | null, now: Date): string {
  const when = [dayLabel(item.dateStart, now), timeLabel(item.time)].filter(Boolean).join(", ");
  const due = item.itemType === "deadline" ? `Due ${when.charAt(0).toLowerCase()}${when.slice(1)}` : when;
  return [due, childName].filter(Boolean).join(" · ");
}

export function reviewPushCopy(count: number, filename: string | null): { title: string; body: string } {
  const one = count === 1;
  return {
    title: `${count} event${one ? "" : "s"} found${filename ? ` in ${filename}` : ""}`,
    body: one ? "Review it to add it to your calendar." : "Review them to add them to your calendar.",
  };
}

/// dateStart is a bare calendar date stored as UTC midnight, so it is compared
/// as a date, never as an instant.
function dayLabel(dateStart: Date | null, now: Date): string {
  if (!dateStart) return "Soon";
  const date = dateStart.toISOString().slice(0, 10);
  if (date === IST_ISO_DATE.format(now)) return "Today";
  if (date === IST_ISO_DATE.format(new Date(now.getTime() + DAY_MS))) return "Tomorrow";
  return new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(dateStart);
}

function timeLabel(time: string | null): string | null {
  const parsed = parseTimeOfDay(time);
  // Older app versions saved "00:00" for an event with no time.
  if (!parsed || (parsed.hours === 0 && parsed.minutes === 0)) return null;
  return `${parsed.hours % 12 || 12}:${String(parsed.minutes).padStart(2, "0")} ${parsed.hours < 12 ? "AM" : "PM"}`;
}
