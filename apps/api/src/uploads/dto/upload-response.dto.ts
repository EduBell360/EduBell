import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { UploadStatus } from "@edubell/shared-types";

/// Response shape only — never the raw Prisma entity (Business Rule 14),
/// same discipline as DocumentResponseDto. No storage keys included.
export class UploadResponseDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ enum: UploadStatus })
  status!: UploadStatus;

  @ApiProperty({ format: "uuid" })
  groupId!: string;

  @ApiPropertyOptional({ nullable: true })
  rejectionReason!: string | null;

  @ApiProperty()
  createdAt!: Date;
}
