import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { AdminGuard } from "../guards/admin.guard";
import { AdminRoleDirectoryService } from "../admin-role-directory.service";
import { PaginatedDto, type Paginated } from "../dto/pagination.dto";
import { AdminAuditLogReaderService } from "./admin-audit-log-reader.service";
import { AdminAuditLogEntryDto, AdminAuditLogSearchQueryDto } from "./dto/admin-audit-log-entry.dto";
import { AdminDirectoryEntryDto } from "./dto/admin-directory-entry.dto";

/// Admin & Audit (Phase 1, Module 9) — where every state-changing admin
/// action from Users & Children (and, later, other modules) becomes
/// visible. Routine GETs are deliberately not audited (see
/// AdminAuditLogReaderService's doc comment).
@ApiTags("admin")
@ApiBearerAuth()
@UseGuards(AdminGuard)
@Controller({ path: "admin", version: "1" })
export class AdminAuditController {
  constructor(
    private readonly auditLogReader: AdminAuditLogReaderService,
    private readonly roleDirectory: AdminRoleDirectoryService,
  ) {}

  @Get("directory")
  @ApiOkResponse({ type: [AdminDirectoryEntryDto] })
  getDirectory(): AdminDirectoryEntryDto[] {
    return this.roleDirectory.listAdmins();
  }

  @Get("audit-log")
  @ApiOkResponse({ type: PaginatedDto(AdminAuditLogEntryDto) })
  getAuditLog(@Query() query: AdminAuditLogSearchQueryDto): Promise<Paginated<AdminAuditLogEntryDto>> {
    return this.auditLogReader.findAll(query);
  }
}
