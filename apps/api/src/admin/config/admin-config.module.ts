import { Module } from "@nestjs/common";
import { AuditLogModule } from "../../audit/audit-log.module";
import { AdminModule } from "../admin.module";
import { AdminGuard } from "../guards/admin.guard";
import { AdminConfigController } from "./admin-config.controller";
import { AdminConfigService } from "./admin-config.service";

@Module({
  // AdminModule for AdminRoleDirectoryService (role-label lookups on the
  // audited write); AuditLogModule for AuditLogService directly (same
  // pattern AdminUsersModule uses) — PrismaService comes from the global
  // DatabaseModule, no explicit import needed.
  imports: [AuditLogModule, AdminModule],
  controllers: [AdminConfigController],
  // AdminGuard isn't exported by AdminModule (it's route-scoped, not shared
  // service state), so it's provided fresh here too, same as every other
  // admin submodule.
  providers: [AdminConfigService, AdminGuard],
})
export class AdminConfigModule {}
