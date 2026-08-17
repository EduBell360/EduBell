import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { ChangeType, CreatedByType } from "@edubell/shared-types";

/// Read-only projection of an EventChangeHistory row (spec §51 — no raw
/// entities). The table itself is append-only (Business Rule 7) — there is
/// deliberately no update/delete DTO to go with this.
export class EventHistoryEntryDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ format: "uuid" })
  eventId!: string;

  @ApiProperty({ enum: CreatedByType })
  changedBy!: CreatedByType;

  @ApiProperty({ enum: ChangeType })
  changeType!: ChangeType;

  @ApiPropertyOptional({ nullable: true })
  fieldName!: string | null;

  @ApiPropertyOptional({ nullable: true })
  oldValue!: string | null;

  @ApiPropertyOptional({ nullable: true })
  newValue!: string | null;

  @ApiProperty()
  changedAt!: Date;
}
