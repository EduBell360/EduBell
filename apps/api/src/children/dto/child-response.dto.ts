import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { ChildStatus } from "@edubell/shared-types";

/// The only shape a Child ever leaves the API as (spec §51 — no raw Prisma
/// entities). Deliberately omits accountId — the client already knows it's
/// looking at its own children (every route here is self-scoped), and
/// echoing it back invites callers to start treating it as a settable field.
export class ChildResponseDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: "Riya" })
  firstName!: string;

  @ApiPropertyOptional({ example: "Sharma", nullable: true })
  lastName!: string | null;

  @ApiPropertyOptional({ nullable: true })
  dateOfBirth!: Date | null;

  @ApiPropertyOptional({ example: "Grade 5", nullable: true })
  grade!: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  schoolId!: string | null;

  @ApiPropertyOptional({ example: "Delhi Public School", nullable: true })
  schoolName!: string | null;

  @ApiProperty({ enum: ChildStatus })
  status!: ChildStatus;

  @ApiProperty()
  createdAt!: Date;
}
