import { Module } from "@nestjs/common";
import { ProvidersModule } from "../providers/providers.module";
import { DocumentsController } from "./documents.controller";
import { DocumentsService } from "./documents.service";
import { DocumentValidationService } from "./document-validation.service";

@Module({
  imports: [ProvidersModule],
  controllers: [DocumentsController],
  providers: [DocumentsService, DocumentValidationService],
  exports: [DocumentsService],
})
export class DocumentsModule {}
