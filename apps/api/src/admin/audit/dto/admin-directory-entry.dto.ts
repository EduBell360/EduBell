import { ApiProperty } from "@nestjs/swagger";

/// One row per allow-listed admin (AdminRoleDirectoryService.listAdmins()) —
/// email + cosmetic role label only, no permissions payload (there is no
/// real RBAC).
export class AdminDirectoryEntryDto {
  @ApiProperty({ example: "vidhi.thakkar@athaca.com" })
  email!: string;

  @ApiProperty({ example: "Admin" })
  role!: string;
}
