import { Body, Controller, Get, Param, Post, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { AdminGuard } from "../guards/admin.guard";
import { AdminRoleDirectoryService } from "../admin-role-directory.service";
import { CurrentAccount, type AccountContext } from "../../common/decorators/current-account.decorator";
import { PaginatedDto, type Paginated } from "../dto/pagination.dto";
import { AdminUsersService } from "./admin-users.service";
import {
  AdminAccountDetailDto,
  AdminAccountPiiDto,
  AdminAccountSearchQueryDto,
  AdminAccountSummaryDto,
  SuspendAccountDto,
} from "./dto/admin-account.dto";
import { AdminChildSummaryDto } from "./dto/admin-child.dto";

/// Users & Children (Phase 1, Module 2). Every route resolves its own
/// AdminGuard explicitly (never inherited) per the plan's module layout
/// convention.
@ApiTags("admin")
@ApiBearerAuth()
@UseGuards(AdminGuard)
@Controller({ path: "admin/users", version: "1" })
export class AdminUsersController {
  constructor(
    private readonly adminUsersService: AdminUsersService,
    private readonly roleDirectory: AdminRoleDirectoryService,
  ) {}

  @Get()
  @ApiOkResponse({ type: PaginatedDto(AdminAccountSummaryDto) })
  findAll(@Query() query: AdminAccountSearchQueryDto): Promise<Paginated<AdminAccountSummaryDto>> {
    return this.adminUsersService.findAll(query);
  }

  @Get(":accountId")
  @ApiOkResponse({ type: AdminAccountDetailDto })
  findOne(@Param("accountId") accountId: string): Promise<AdminAccountDetailDto> {
    return this.adminUsersService.findOne(accountId);
  }

  @Get(":accountId/children")
  @ApiOkResponse({ type: [AdminChildSummaryDto] })
  findChildren(@Param("accountId") accountId: string): Promise<AdminChildSummaryDto[]> {
    return this.adminUsersService.findChildren(accountId);
  }

  @Get(":accountId/pii")
  @ApiOkResponse({ type: AdminAccountPiiDto })
  revealPii(@Param("accountId") accountId: string, @CurrentAccount() account: AccountContext): Promise<AdminAccountPiiDto> {
    return this.adminUsersService.revealPii(accountId, this.toCaller(account));
  }

  @Post(":accountId/suspend")
  @ApiOkResponse({ type: AdminAccountDetailDto })
  suspend(
    @Param("accountId") accountId: string,
    @CurrentAccount() account: AccountContext,
    @Body() dto: SuspendAccountDto,
  ): Promise<AdminAccountDetailDto> {
    return this.adminUsersService.suspend(accountId, this.toCaller(account), dto);
  }

  @Post(":accountId/reactivate")
  @ApiOkResponse({ type: AdminAccountDetailDto })
  reactivate(@Param("accountId") accountId: string, @CurrentAccount() account: AccountContext): Promise<AdminAccountDetailDto> {
    return this.adminUsersService.reactivate(accountId, this.toCaller(account));
  }

  private toCaller(account: AccountContext) {
    return { id: account.id, email: account.email, role: this.roleDirectory.getRoleLabel(account.email) };
  }
}
