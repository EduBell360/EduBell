import { Body, Controller, Get, Param, Post, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { AdminGuard } from "../guards/admin.guard";
import { AdminRoleDirectoryService } from "../admin-role-directory.service";
import { CurrentAccount, type AccountContext } from "../../common/decorators/current-account.decorator";
import { PaginatedDto, type Paginated, PaginationQueryDto } from "../dto/pagination.dto";
import { AdminDocumentSummaryDto } from "../documents/dto/admin-document.dto";
import { AdminAccountDetailDto, AdminAccountSummaryDto, SuspendAccountDto } from "../users/dto/admin-account.dto";
import { AdminAuditLogEntryDto } from "../audit/dto/admin-audit-log-entry.dto";
import { AdminTrustSafetyService } from "./admin-trust-safety.service";

/// Trust & Safety (Phase 5, Module 8). Every route resolves its own
/// AdminGuard explicitly (never inherited) per the plan's module layout
/// convention. Nothing here is audited beyond what the delegated-to service
/// methods already audit themselves (suspend/reactivate) — the list routes
/// are routine browsing, same as their originating modules.
@ApiTags("admin")
@ApiBearerAuth()
@UseGuards(AdminGuard)
@Controller({ path: "admin/trust-safety", version: "1" })
export class AdminTrustSafetyController {
  constructor(
    private readonly adminTrustSafetyService: AdminTrustSafetyService,
    private readonly roleDirectory: AdminRoleDirectoryService,
  ) {}

  @Get("suspicious-uploads")
  @ApiOkResponse({ type: PaginatedDto(AdminDocumentSummaryDto) })
  getSuspiciousUploads(@Query() query: PaginationQueryDto): Promise<Paginated<AdminDocumentSummaryDto>> {
    return this.adminTrustSafetyService.getSuspiciousUploads(query);
  }

  @Get("rate-limit-events")
  @ApiOkResponse({ type: PaginatedDto(AdminAuditLogEntryDto) })
  getRateLimitEvents(@Query() query: PaginationQueryDto): Promise<Paginated<AdminAuditLogEntryDto>> {
    return this.adminTrustSafetyService.getRateLimitEvents(query);
  }

  @Get("suspended-accounts")
  @ApiOkResponse({ type: PaginatedDto(AdminAccountSummaryDto) })
  getSuspendedAccounts(@Query() query: PaginationQueryDto): Promise<Paginated<AdminAccountSummaryDto>> {
    return this.adminTrustSafetyService.getSuspendedAccounts(query);
  }

  // Re-exposed here (thin delegation to AdminUsersService, same audit
  // behavior as the originals) purely for discoverability — Trust & Safety
  // is the natural place an admin looks for "block this user", not a second
  // implementation.
  @Post("accounts/:accountId/suspend")
  @ApiOkResponse({ type: AdminAccountDetailDto })
  suspendAccount(
    @Param("accountId") accountId: string,
    @CurrentAccount() account: AccountContext,
    @Body() dto: SuspendAccountDto,
  ): Promise<AdminAccountDetailDto> {
    return this.adminTrustSafetyService.suspendAccount(accountId, this.toCaller(account), dto);
  }

  @Post("accounts/:accountId/reactivate")
  @ApiOkResponse({ type: AdminAccountDetailDto })
  reactivateAccount(
    @Param("accountId") accountId: string,
    @CurrentAccount() account: AccountContext,
  ): Promise<AdminAccountDetailDto> {
    return this.adminTrustSafetyService.reactivateAccount(accountId, this.toCaller(account));
  }

  private toCaller(account: AccountContext) {
    return { id: account.id, email: account.email, role: this.roleDirectory.getRoleLabel(account.email) };
  }
}
