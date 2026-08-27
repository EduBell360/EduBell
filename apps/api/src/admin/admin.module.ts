import { Module } from "@nestjs/common";
import { AnalyticsModule } from "../analytics/analytics.module";
import { AdminController } from "./admin.controller";
import { AdminService } from "./admin.service";
import { AdminGuard } from "./guards/admin.guard";
import { AdminRoleDirectoryService } from "./admin-role-directory.service";

@Module({
  imports: [AnalyticsModule],
  controllers: [AdminController],
  providers: [AdminService, AdminGuard, AdminRoleDirectoryService],
  // Exported so future admin submodules (users/events/documents/ai-quality/
  // notifications/trust-safety/audit) can inject it directly rather than
  // each re-importing AdminModule in full.
  exports: [AdminService, AdminRoleDirectoryService],
})
export class AdminModule {}
