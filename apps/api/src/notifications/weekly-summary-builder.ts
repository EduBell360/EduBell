/// Deterministic (no AI) Friday-night WhatsApp weekly summary builder (spec
/// §42: "never use AI simply to rewrite event information") — a pure
/// function so its exact output is unit-testable without touching Prisma or
/// a WhatsAppProvider.
export interface WeeklySummaryChild {
  id: string;
  firstName: string;
}

export interface WeeklySummaryEvent {
  // D18: empty audience = whole family — a null childId here is a real,
  // intentional "applies to every child", not an unresolved/unmatched item
  // (those stay in review and never reach this CONFIRMED-only query).
  childId: string | null;
  itemType: string;
  title: string;
  dueAt: Date | null;
}

const IST_DATE_FORMAT = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  weekday: "short",
  day: "numeric",
  month: "short",
});

function formatWhen(when: Date): string {
  return IST_DATE_FORMAT.format(when);
}

export function weeklySummarySubject(eventCount: number): string {
  if (eventCount === 0) return "No school events in the next 7 days";
  return `${eventCount} school event${eventCount === 1 ? "" : "s"} in the next 7 days`;
}

export function buildWeeklySummaryMessage(children: WeeklySummaryChild[], events: WeeklySummaryEvent[]): string {
  const lines = [`EduBell: ${weeklySummarySubject(events.length)}`, ""];

  for (const child of children) {
    lines.push(`${child.firstName}:`);
    const childEvents = events
      .filter((e) => e.childId === child.id || e.childId === null)
      .sort((a, b) => a.dueAt!.getTime() - b.dueAt!.getTime());

    if (childEvents.length === 0) {
      lines.push("  Nothing scheduled.");
    } else {
      for (const event of childEvents) {
        const label = event.itemType === "deadline" ? `Due ${formatWhen(event.dueAt!)}` : formatWhen(event.dueAt!);
        lines.push(`  • ${event.title} — ${label}`);
      }
    }
    lines.push("");
  }

  return lines.join("\n").trim();
}
