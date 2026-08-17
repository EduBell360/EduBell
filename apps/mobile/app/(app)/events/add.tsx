import { ScreenPlaceholder } from "@edubell/ui";

/// Add Academic Event (spec §4, §39, screen 9). NOT a generic calendar-event
/// form — category picker restricted to the academic allowlist
/// (@edubell/shared-types MANUAL_EVENT_CATEGORIES), wired to
/// POST /api/v1/events in Part 14.
export default function AddAcademicEventScreen() {
  return <ScreenPlaceholder title="Add Academic Event" note="Academic-category form — wired in Part 14." />;
}
