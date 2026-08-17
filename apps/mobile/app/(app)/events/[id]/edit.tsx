import { useLocalSearchParams } from "expo-router";
import { ScreenPlaceholder } from "@edubell/ui";

/// Edit Event (spec §39, screen 10). Wired to PATCH /api/v1/events/:id in
/// Part 14 — edits are recorded in event history (Business Rule 7, Part 10).
export default function EditEventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ScreenPlaceholder title="Edit Event" note={`Event ${id} — wired in Part 14.`} />;
}
