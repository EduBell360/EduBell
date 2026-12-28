import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { FamilyItemReviewStatus } from "@edubell/shared-types";

/// Response shape only — never the raw Prisma entity (Business Rule 14).
export class FamilyItemResponseDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  uploadId!: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  childId!: string | null;

  @ApiProperty()
  itemType!: string;

  @ApiPropertyOptional({ nullable: true })
  category!: string | null;

  @ApiProperty()
  title!: string;

  @ApiPropertyOptional({ nullable: true })
  titleEn!: string | null;

  @ApiPropertyOptional({ nullable: true })
  schoolSectionLabel!: string | null;

  @ApiProperty({ type: [String] })
  grades!: string[];

  @ApiProperty({ type: [String] })
  sections!: string[];

  @ApiPropertyOptional({ nullable: true })
  dateStart!: Date | null;

  @ApiPropertyOptional({ nullable: true })
  dateEnd!: Date | null;

  @ApiPropertyOptional({ nullable: true })
  time!: string | null;

  @ApiPropertyOptional({ nullable: true })
  location!: string | null;

  @ApiProperty({ type: [String] })
  requirements!: string[];

  @ApiPropertyOptional({ nullable: true })
  parentAction!: string | null;

  @ApiPropertyOptional({ nullable: true })
  details!: string | null;

  @ApiProperty()
  sourceQuote!: string;

  @ApiProperty()
  confidence!: number;

  @ApiProperty()
  possiblyCutOff!: boolean;

  @ApiProperty({ enum: FamilyItemReviewStatus })
  reviewStatus!: FamilyItemReviewStatus;

  @ApiPropertyOptional({ nullable: true })
  rejectionReason!: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  possibleDuplicateOfId!: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  mergedIntoId!: string | null;

  @ApiProperty()
  hasOpenQuestions!: boolean;

  /// Brief §9: true when this item was copied from a cross-family canonical
  /// item (D10) rather than extracted fresh for this family — the client
  /// uses this to decide whether to offer "report this shared item".
  @ApiProperty()
  isSharedFromCanonical!: boolean;

  @ApiProperty()
  createdAt!: Date;
}
