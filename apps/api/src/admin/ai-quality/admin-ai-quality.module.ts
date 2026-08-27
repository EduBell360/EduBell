import { Module } from "@nestjs/common";
import { AdminGuard } from "../guards/admin.guard";
import { AdminAiQualityController } from "./admin-ai-quality.controller";
import { AdminAiQualityService } from "./admin-ai-quality.service";

/// AI Quality (Phase 3, Module 5) — read-only; no AdminModule/AuditLogModule
/// import needed since no route here is audited and this module doesn't use
/// AdminRoleDirectoryService (PrismaService comes from the global
/// DatabaseModule). Mirrors AdminEventsModule's identical layout.
@Module({
  controllers: [AdminAiQualityController],
  // AdminGuard provided fresh (see AdminUsersModule/AdminEventsModule's
  // identical comment — it isn't exported by AdminModule and only needs
  // the global AppConfigService).
  providers: [AdminAiQualityService, AdminGuard],
})
export class AdminAiQualityModule {}
