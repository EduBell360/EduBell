import { Module } from "@nestjs/common";
import { ProvidersModule } from "../providers/providers.module";
import { EventHistoryModule } from "../event-history/event-history.module";
import { NotificationsModule } from "../notifications/notifications.module";
import { BusinessRulesService } from "./business-rules.service";
import { DocumentProcessCompletionListener } from "./document-process-completion.listener";

/// Only touches Document/Event/Child/DocumentProcessingJob directly (Prisma
/// is global), reaches EventHistoryModule for its one public method, and
/// NotificationsModule to push a "ready for review" nudge (async Inbox
/// feature) — never
/// imported by, and never reaches into, any other feature module's
/// internals beyond that, matching this repo's existing module-boundary
/// shape (spec: "design for future splittability" without actually
/// splitting anything). No circular import: NotificationsModule only
/// imports ProvidersModule.
@Module({
  imports: [ProvidersModule, EventHistoryModule, NotificationsModule],
  providers: [BusinessRulesService, DocumentProcessCompletionListener],
  exports: [BusinessRulesService],
})
export class BusinessRulesModule {}
