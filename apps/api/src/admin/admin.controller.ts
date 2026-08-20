import { Controller, Get, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { AdminGuard } from "./guards/admin.guard";
import { AdminService } from "./admin.service";
import { AggregateMetricsDto } from "../analytics/dto/aggregate-metrics.dto";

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
}
