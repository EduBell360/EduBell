import { useLocalSearchParams } from "expo-router";
import { ScreenPlaceholder } from "@edubell/ui";

/// Review Extracted Events (spec §40, §39, screen 13) — "Here's what we
/// found" human-review UX with Confirm/Edit/Delete/Change-child actions.
/// Wired in Part 23, after the confidence-scoring pipeline (Part 21) exists.
export default function ReviewExtractedEventsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ScreenPlaceholder title="Review Extracted Events" note={`Document ${id} — wired in Part 23.`} />;
}
