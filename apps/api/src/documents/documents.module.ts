import { Module } from "@nestjs/common";
import { ProvidersModule } from "../providers/providers.module";
import { DocumentsController } from "./documents.controller";
import { DocumentsService } from "./documents.service";
import { DocumentValidationService } from "./document-validation.service";
import { DocumentScanCompletionListener } from "./document-scan-completion.listener";

@Module({
  imports: [ProvidersModule],
  controllers: [DocumentsController],
  providers: [DocumentsService, DocumentValidationService, DocumentScanCompletionListener],
  // DocumentValidationService is exported so the new Document Engine
  // pipeline (apps/api/src/uploads) can reuse it unchanged — it validates
  // raw bytes, not the Document model, so it's equally correct for Upload.
  exports: [DocumentsService, DocumentValidationService],
})
export class DocumentsModule {}
