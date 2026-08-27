import { ApiProperty } from "@nestjs/swagger";

/// Identity check for the signed-in admin — email + cosmetic role label
/// only (no permissions payload: there is no real RBAC, see
/// AdminRoleDirectoryService's doc comment).
export class AdminMeDto {
  @ApiProperty({ example: "vidhi.thakkar@athaca.com" })
  email!: string;

  @ApiProperty({ example: "Admin" })
  role!: string;
}
