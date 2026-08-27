import { Module } from "@nestjs/common";
import { AdminGuard } from "../guards/admin.guard";
import { AdminEventsController } from "./admin-events.controller";
import { AdminEventsService } from "./admin-events.service";
import { AdminEventHistoryService } from "./admin-event-history.service";

/// Events (Phase 2, Module 3) — read-only; no AdminModule/AuditLogModule
/// import needed since neither route is audited and this module doesn't
/// use AdminRoleDirectoryService (PrismaService comes from the global
/// DatabaseModule).
@Module({
  controllers: [AdminEventsController],
  // AdminGuard provided fresh (see AdminUsersModule's identical comment —
  // it isn't exported by AdminModule and only needs the global AppConfigService).
  providers: [AdminEventsService, AdminEventHistoryService, AdminGuard],
})
export class AdminEventsModule {}
