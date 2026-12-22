import { Module } from "@nestjs/common";
import { DocumentValidationService } from "./document-validation.service";

/// Extracted from the (now-deleted) legacy DocumentsModule (brief §2/§17
/// removal pass) — DocumentValidationService/detectFileType validate raw
/// bytes, not the Document model, so they're equally correct for
/// UploadsService and SupportService, the two real consumers.
@Module({
  providers: [DocumentValidationService],
  exports: [DocumentValidationService],
})
export class FileValidationModule {}
