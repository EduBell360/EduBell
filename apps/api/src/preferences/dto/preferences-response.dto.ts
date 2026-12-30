import { ApiProperty } from "@nestjs/swagger";

/// spec §43: the MVP UI stays simple — one toggle per channel, not per
/// item-type/category.
export class PreferencesResponseDto {
  @ApiProperty()
  pushEnabled!: boolean;

  @ApiProperty()
  whatsappWeeklySummaryOptIn!: boolean;
}
