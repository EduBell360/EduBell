import { Module } from "@nestjs/common";
import { AdminGuard } from "../guards/admin.guard";
import { AdminNotificationsController } from "./admin-notifications.controller";
import { AdminNotificationsService } from "./admin-notifications.service";

/// Notifications (Phase 4, Module 6) — read-only; no AdminModule/
/// AuditLogModule import needed since no route here is audited and this
/// module doesn't use AdminRoleDirectoryService (PrismaService comes from
/// the global DatabaseModule). Mirrors AdminAiQualityModule/AdminEventsModule's
/// identical layout.
@Module({
  controllers: [AdminNotificationsController],
  // AdminGuard provided fresh (see AdminUsersModule/AdminEventsModule's
  // identical comment — it isn't exported by AdminModule and only needs
  // the global AppConfigService).
  providers: [AdminNotificationsService, AdminGuard],
})
export class AdminNotificationsModule {}
