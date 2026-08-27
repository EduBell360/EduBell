import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { ChildStatus } from "@edubell/shared-types";

/// Deliberately omits dateOfBirth — flagged in the Phase 1 summary as an
/// intentional deferral (per the plan), not a gap to fill in silently later.
export class AdminChildSummaryDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty()
  firstName!: string;

  @ApiPropertyOptional({ nullable: true })
  lastName!: string | null;

  @ApiPropertyOptional({ nullable: true })
  grade!: string | null;

  @ApiProperty({ enum: ChildStatus })
  status!: ChildStatus;
}
