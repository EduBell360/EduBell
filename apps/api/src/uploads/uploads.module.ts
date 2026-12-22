import { Module } from "@nestjs/common";
import { ProvidersModule } from "../providers/providers.module";
import { FileValidationModule } from "../file-validation/file-validation.module";
import { NotificationsModule } from "../notifications/notifications.module";
import { UploadsController } from "./uploads.controller";
import { UploadsService } from "./uploads.service";
import { ClamAvScannerService } from "./clam-av-scanner.service";
import { UploadExtractionListener } from "./upload-extraction.listener";

/// Document Engine (brief §5, §10) — now the only document-processing
/// pipeline in this repo (the legacy Document/Event-based one was removed,
/// brief §2/§17). Reuses DocumentValidationService (FileValidationModule)
/// and NotificationsService (NotificationsModule) rather than duplicating
/// either.
@Module({
  imports: [ProvidersModule, FileValidationModule, NotificationsModule],
  controllers: [UploadsController],
  providers: [UploadsService, ClamAvScannerService, UploadExtractionListener],
  exports: [UploadsService],
})
export class UploadsModule {}
