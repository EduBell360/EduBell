import { Controller, Get } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { AdminService } from "./admin.service";

/// Admin authentication/authorization (separate from parent auth, spec §48) is
/// added in Part 29 alongside the real dashboard.
@ApiTags("admin")
@Controller({ path: "admin", version: "1" })
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get("dashboard")
  getDashboard() {
    return this.adminService.getDashboardMetrics();
  }
}
