import { Module } from "@nestjs/common";
import { AdminModule } from "../admin.module";
import { AdminGuard } from "../guards/admin.guard";
import { AdminUsersModule } from "../users/admin-users.module";
import { AdminDocumentsModule } from "../documents/admin-documents.module";
import { AdminAuditModule } from "../audit/admin-audit.module";
import { AdminTrustSafetyController } from "./admin-trust-safety.controller";
import { AdminTrustSafetyService } from "./admin-trust-safety.service";

@Module({
  // AdminModule for AdminRoleDirectoryService (role-label lookups on the
  // delegated suspend/reactivate writes); AdminUsersModule/
  // AdminDocumentsModule/AdminAuditModule for their exported services —
  // this module is explicitly compositional (spec: "reuses Module 2/4's
  // logic/DTOs, not duplicates them"), so it depends on those modules
  // directly rather than reimplementing anything.
  imports: [AdminModule, AdminUsersModule, AdminDocumentsModule, AdminAuditModule],
  controllers: [AdminTrustSafetyController],
  // AdminGuard isn't exported by AdminModule (it's route-scoped, not shared
  // service state), so it's provided fresh here too — same pattern as every
  // other admin submodule.
  providers: [AdminTrustSafetyService, AdminGuard],
})
export class AdminTrustSafetyModule {}
