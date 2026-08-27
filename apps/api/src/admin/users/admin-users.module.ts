import { Module } from "@nestjs/common";
import { AuditLogModule } from "../../audit/audit-log.module";
import { AdminModule } from "../admin.module";
import { AdminGuard } from "../guards/admin.guard";
import { AdminUsersController } from "./admin-users.controller";
import { AdminUsersService } from "./admin-users.service";

@Module({
  // AdminModule for AdminRoleDirectoryService (role-label lookups on every
  // audited write); AuditLogModule for AuditLogService directly (same
  // pattern ConsentModule uses) — PrismaService comes from the global
  // DatabaseModule, no explicit import needed.
  imports: [AuditLogModule, AdminModule],
  controllers: [AdminUsersController],
  // AdminGuard isn't exported by AdminModule (it's route-scoped, not shared
  // service state), so it's provided fresh here too — it only depends on
  // the globally-provided AppConfigService, so this is cheap and safe.
  providers: [AdminUsersService, AdminGuard],
  // Exported so AdminTrustSafetyModule (Module 8) can inject it directly for
  // thin delegation (suspend/reactivate/getSuspendedAccounts) rather than
  // duplicating its logic — the plan's explicit "compositional, not a
  // second implementation" requirement.
  exports: [AdminUsersService],
})
export class AdminUsersModule {}
