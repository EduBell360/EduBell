import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { DocumentStatus } from "@edubell/shared-types";

/// Response shape only — never the raw Prisma entity (spec §51). No
/// storage keys are ever included (they're internal R2 object paths, not
/// something a client should see — access is always via a signed URL,
/// added once a "view document" flow needs one).
export class DocumentResponseDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty()
  originalFilename!: string;

  @ApiProperty({ enum: DocumentStatus })
  status!: DocumentStatus;

  @ApiPropertyOptional({ nullable: true })
  rejectionReason!: string | null;

  @ApiProperty()
  createdAt!: Date;

  /// Inbox row summary — how many of this document's extracted
  /// events are still awaiting parent confirmation vs. already accepted.
  /// Zero for a document with no events at all yet (still processing,
  /// failed, or rejected).
  @ApiProperty()
  pendingReviewCount!: number;

  @ApiProperty()
  activeEventsCount!: number;
}
