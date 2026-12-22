import { Module } from "@nestjs/common";
import { ProvidersModule } from "../providers/providers.module";
import { DocumentsModule } from "../documents/documents.module";
import { NotificationsModule } from "../notifications/notifications.module";
import { UploadsController } from "./uploads.controller";
import { UploadsService } from "./uploads.service";
import { ClamAvScannerService } from "./clam-av-scanner.service";
import { UploadExtractionListener } from "./upload-extraction.listener";

/// Document Engine (brief §5, §10) — the new, additive pipeline living
/// alongside the legacy DocumentsModule until the removal pass (build order
/// step 4) retires it. Reuses DocumentValidationService (DocumentsModule)
/// and NotificationsService (NotificationsModule) rather than duplicating
/// either.
@Module({
  imports: [ProvidersModule, DocumentsModule, NotificationsModule],
  controllers: [UploadsController],
  providers: [UploadsService, ClamAvScannerService, UploadExtractionListener],
  exports: [UploadsService],
})
export class UploadsModule {}
