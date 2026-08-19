import { EventType, MANUAL_EVENT_CATEGORIES } from "@edubell/shared-types";

/// Human-readable labels for the constrained "Add Academic Event" category
/// picker (spec §4, Business Rule 9). Only MANUAL_EVENT_CATEGORIES are ever
/// offered here — the full EventType enum includes categories (e.g.
/// HOLIDAY, STUDY_ACTIVITY isn't manual-eligible in some flows) that are
/// only ever set by the AI extraction pipeline (Part 20+), never by a
/// parent typing a title.
const LABELS: Record<EventType, string> = {
  [EventType.EXAM]: "Exam",
  [EventType.OLYMPIAD]: "Olympiad",
  [EventType.COMPETITIVE_EXAM]: "Competitive Exam",
  [EventType.ASSIGNMENT]: "Assignment",
  [EventType.HOMEWORK]: "Homework",
  [EventType.PROJECT]: "Project",
  [EventType.COMPETITION]: "Competition",
  [EventType.PTM]: "Parent-Teacher Meeting",
  [EventType.SCHOOL_EVENT]: "School Event",
  [EventType.SPORTS]: "Sports",
  [EventType.FIELD_TRIP]: "Field Trip",
  [EventType.DEADLINE]: "Deadline",
  [EventType.HOLIDAY]: "Holiday",
  [EventType.STUDY_ACTIVITY]: "Study Activity",
  [EventType.OTHER_ACADEMIC]: "Other Academic",
};

export function eventTypeLabel(eventType: string): string {
  return LABELS[eventType as EventType] ?? eventType;
}

export const MANUAL_EVENT_CATEGORY_OPTIONS = MANUAL_EVENT_CATEGORIES.map((value) => ({
  value,
  label: LABELS[value],
}));

/// The full EventType set, used for editing an *existing* event (Edit Event
/// screen, Part 23's Review Extracted Events) — unlike creating a brand-new
/// one, editing must allow keeping/choosing an extraction-only category
/// (e.g. HOMEWORK) an AI-created event may already be in (Business Rule 6;
/// see UpdateEventDto's doc comment on the matching server-side relaxation).
export const ALL_EVENT_CATEGORY_OPTIONS = Object.values(EventType).map((value) => ({
  value,
  label: LABELS[value],
}));
