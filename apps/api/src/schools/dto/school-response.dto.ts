import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

/// spec §51 — no raw entities. Deliberately omits `metadata` (an internal
/// free-form bag, not a stable client-facing contract).
export class SchoolResponseDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: "Delhi Public School" })
  name!: string;

  @ApiPropertyOptional({ nullable: true })
  address!: string | null;

  @ApiPropertyOptional({ example: "Bengaluru", nullable: true })
  city!: string | null;

  @ApiPropertyOptional({ example: "Karnataka", nullable: true })
  state!: string | null;

  @ApiPropertyOptional({ example: "CBSE", nullable: true })
  board!: string | null;
}
