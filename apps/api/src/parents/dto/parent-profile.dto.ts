import { ApiProperty } from "@nestjs/swagger";
import { FamilyRelation } from "@edubell/shared-types";

/// The only shape a parent's own profile ever leaves the API as — never the
/// raw Prisma `Account` row (spec §51: "Do not expose database entities
/// directly"). Deliberately omits `auth0UserId` (an internal identity-vendor
/// implementation detail, not something the app needs) and any technical
/// provenance fields.
export class ParentProfileDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: "+919876543210" })
  phoneNumber!: string;

  @ApiProperty({ example: "Priya Sharma", nullable: true })
  displayName!: string | null;

  @ApiProperty({ enum: FamilyRelation, nullable: true })
  relation!: FamilyRelation | null;

  @ApiProperty({ example: "priya@example.com", nullable: true })
  email!: string | null;

  @ApiProperty({ enum: ["ACTIVE", "SUSPENDED", "DELETED"] })
  status!: string;

  @ApiProperty()
  createdAt!: Date;
}
