import { ApiProperty } from "@nestjs/swagger";
import { DocumentStatus } from "@edubell/shared-types";

/// Response shape only — never the raw Prisma entity (spec §51). Filled in
/// for real in Part 15.
export class DocumentResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  originalFilename!: string;

  @ApiProperty({ enum: DocumentStatus })
  status!: DocumentStatus;

  @ApiProperty()
  createdAt!: string;
}
