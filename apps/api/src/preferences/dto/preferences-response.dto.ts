import { ApiProperty } from "@nestjs/swagger";

/// spec §43: category/event-level granularity exists in the schema
/// (NotificationPreference has an optional eventType column) but the MVP UI
/// stays simple — one toggle per channel, always eventType=null rows
/// server-side. Widening this to per-category toggles later needs no schema
/// change, only a richer DTO/UI.
export class PreferencesResponseDto {
  @ApiProperty()
  pushEnabled!: boolean;

  @ApiProperty()
  whatsappWeeklySummaryOptIn!: boolean;
}
