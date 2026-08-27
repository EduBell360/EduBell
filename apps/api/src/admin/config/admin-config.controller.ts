import { Body, Controller, Get, Param, Put, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { AdminGuard } from "../guards/admin.guard";
import { AdminRoleDirectoryService } from "../admin-role-directory.service";
import { CurrentAccount, type AccountContext } from "../../common/decorators/current-account.decorator";
import { AdminConfigService } from "./admin-config.service";
import { AdminSystemConfigEntryDto, UpdateSystemConfigDto } from "./dto/admin-system-config.dto";

/// Configuration (Phase 6, Module 10). Every route resolves its own
/// AdminGuard explicitly (never inherited) per the plan's module layout
/// convention.
@ApiTags("admin")
@ApiBearerAuth()
@UseGuards(AdminGuard)
@Controller({ path: "admin/config", version: "1" })
export class AdminConfigController {
  constructor(
    private readonly adminConfigService: AdminConfigService,
    private readonly roleDirectory: AdminRoleDirectoryService,
  ) {}

  @Get()
  @ApiOkResponse({ type: [AdminSystemConfigEntryDto] })
  findAll(): Promise<AdminSystemConfigEntryDto[]> {
    return this.adminConfigService.findAll();
  }

  @Get(":key")
  @ApiOkResponse({ type: AdminSystemConfigEntryDto })
  findOne(@Param("key") key: string): Promise<AdminSystemConfigEntryDto> {
    return this.adminConfigService.findOne(key);
  }

  @Put(":key")
  @ApiOkResponse({ type: AdminSystemConfigEntryDto })
  update(
    @Param("key") key: string,
    @CurrentAccount() account: AccountContext,
    @Body() dto: UpdateSystemConfigDto,
  ): Promise<AdminSystemConfigEntryDto> {
    return this.adminConfigService.update(key, dto, this.toCaller(account));
  }

  private toCaller(account: AccountContext) {
    return { id: account.id, email: account.email, role: this.roleDirectory.getRoleLabel(account.email) };
  }
}
