import { Controller, Get, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { AdminGuard } from "./guards/admin.guard";
import { AdminService } from "./admin.service";
import { AggregateMetricsDto } from "../analytics/dto/aggregate-metrics.dto";
import { AdminMeDto } from "./dto/admin-me.dto";
import { CurrentAccount, type AccountContext } from "../common/decorators/current-account.decorator";

/// Admin authentication/authorization is separate from parent auth (spec
/// §48, Decision D9) but is not a second login system — see AdminGuard.
@ApiTags("admin")
@ApiBearerAuth()
@UseGuards(AdminGuard)
@Controller({ path: "admin", version: "1" })
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get("dashboard")
  @ApiOkResponse({ type: AggregateMetricsDto })
  getDashboard(): Promise<AggregateMetricsDto> {
    return this.adminService.getDashboardMetrics();
  }

  /// Routine identity check — not audited (see AdminRoleDirectoryService's
  /// doc comment: no permission gating exists to log, this is purely "who
  /// am I / what's my cosmetic role label").
  @Get("me")
  @ApiOkResponse({ type: AdminMeDto })
  getMe(@CurrentAccount() account: AccountContext): AdminMeDto {
    return this.adminService.getMe(account.email);
  }
}
