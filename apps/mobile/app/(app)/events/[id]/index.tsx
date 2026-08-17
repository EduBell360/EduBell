import { useLocalSearchParams } from "expo-router";
import { ScreenPlaceholder } from "@edubell/ui";

/// Event Details (spec §34, §39, screen 8) — includes "View Source" link to
/// the originating document/page once documents exist. Wired in Part 13.
export default function EventDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ScreenPlaceholder title="Event Details" note={`Event ${id} — wired in Part 13.`} />;
}
