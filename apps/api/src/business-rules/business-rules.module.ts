import { Module } from "@nestjs/common";
import { ProvidersModule } from "../providers/providers.module";
import { EventHistoryModule } from "../event-history/event-history.module";
import { BusinessRulesService } from "./business-rules.service";
import { DocumentProcessCompletionListener } from "./document-process-completion.listener";

/// Only touches Document/Event/Child/DocumentProcessingJob directly (Prisma
/// is global) and reaches EventHistoryModule for its one public method —
/// never imported by, and never reaches into, any other feature module's
/// internals, matching this repo's existing module-boundary shape (spec:
/// "design for future splittability" without actually splitting anything).
@Module({
  imports: [ProvidersModule, EventHistoryModule],
  providers: [BusinessRulesService, DocumentProcessCompletionListener],
  exports: [BusinessRulesService],
})
export class BusinessRulesModule {}
