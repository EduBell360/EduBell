import type { ComponentProps } from "react";
import { Ionicons } from "@expo/vector-icons";
import { EventType } from "@edubell/shared-types";
import { defaultEventColor, eventTypeColors, type EventColorToken } from "@edubell/ui";

type IoniconName = ComponentProps<typeof Ionicons>["name"];

/// Icon per academic event category — paired with @edubell/ui's
/// eventTypeColors (which stays decoupled from @edubell/shared-types) to
/// give every category a consistent icon + color across the app.
const ICONS: Record<EventType, IoniconName> = {
  [EventType.EXAM]: "document-text",
  [EventType.OLYMPIAD]: "trophy",
  [EventType.COMPETITIVE_EXAM]: "school",
  [EventType.ASSIGNMENT]: "clipboard",
  [EventType.HOMEWORK]: "book",
  [EventType.PROJECT]: "construct",
  [EventType.COMPETITION]: "medal",
  [EventType.PTM]: "people",
  [EventType.SCHOOL_EVENT]: "calendar",
  [EventType.SPORTS]: "football",
  [EventType.FIELD_TRIP]: "bus",
  [EventType.DEADLINE]: "alarm",
  [EventType.HOLIDAY]: "sunny",
  [EventType.STUDY_ACTIVITY]: "bulb",
  [EventType.OTHER_ACADEMIC]: "ellipsis-horizontal-circle",
};

export interface EventTypeMeta extends EventColorToken {
  icon: IoniconName;
}

export function eventTypeMeta(eventType: string): EventTypeMeta {
  const icon = ICONS[eventType as EventType] ?? "calendar-outline";
  const color = eventTypeColors[eventType] ?? defaultEventColor;
  return { icon, ...color };
}
