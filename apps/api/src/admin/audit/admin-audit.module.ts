import { Module } from "@nestjs/common";
import { AdminModule } from "../admin.module";
import { AdminGuard } from "../guards/admin.guard";
import { AdminAuditController } from "./admin-audit.controller";
import { AdminAuditLogReaderService } from "./admin-audit-log-reader.service";

@Module({
  // AdminModule for AdminRoleDirectoryService — PrismaService comes from
  // the global DatabaseModule, no explicit import needed.
  imports: [AdminModule],
  controllers: [AdminAuditController],
  // AdminGuard provided fresh (see AdminUsersModule's identical comment —
  // it isn't exported by AdminModule and only needs the global AppConfigService).
  providers: [AdminAuditLogReaderService, AdminGuard],
  // Exported so AdminTrustSafetyModule (Module 8) can delegate
  // getRateLimitEvents to the same reader rather than duplicating it.
  exports: [AdminAuditLogReaderService],
})
export class AdminAuditModule {}
