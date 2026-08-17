import { useLocalSearchParams } from "expo-router";
import { ScreenPlaceholder } from "@edubell/ui";

/// Processing Status (spec §39, screen 12). Polls GET /api/v1/documents/:id
/// in Part 16, tracking the document_status state machine (spec §20).
export default function ProcessingStatusScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ScreenPlaceholder title="Processing Status" note={`Document ${id} — wired in Part 16.`} />;
}
