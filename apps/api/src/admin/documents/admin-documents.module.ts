import { Module } from "@nestjs/common";
import { AuditLogModule } from "../../audit/audit-log.module";
import { ProvidersModule } from "../../providers/providers.module";
import { AdminModule } from "../admin.module";
import { AdminGuard } from "../guards/admin.guard";
import { AdminDocumentsController } from "./admin-documents.controller";
import { AdminDocumentsService } from "./admin-documents.service";

@Module({
  // AdminModule for AdminRoleDirectoryService (role-label lookups on the
  // audited signed-URL write); AuditLogModule for AuditLogService directly
  // (same pattern AdminUsersModule uses); ProvidersModule for STORAGE_PROVIDER
  // — PrismaService comes from the global DatabaseModule, no explicit import
  // needed.
  imports: [AuditLogModule, AdminModule, ProvidersModule],
  controllers: [AdminDocumentsController],
  // AdminGuard isn't exported by AdminModule (it's route-scoped, not shared
  // service state), so it's provided fresh here too — see AdminUsersModule's
  // identical comment.
  providers: [AdminDocumentsService, AdminGuard],
  // Exported so AdminTrustSafetyModule (Module 8) can delegate
  // getSuspiciousUploads to the same query logic rather than duplicating it.
  exports: [AdminDocumentsService],
})
export class AdminDocumentsModule {}
