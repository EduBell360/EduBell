import { Module } from "@nestjs/common";
import { ProvidersModule } from "../providers/providers.module";
import { FileValidationModule } from "../file-validation/file-validation.module";
import { NotificationsModule } from "../notifications/notifications.module";
import { ConsentModule } from "../consent/consent.module";
import { UploadsController } from "./uploads.controller";
import { UploadsService } from "./uploads.service";
import { ClamAvScannerService } from "./clam-av-scanner.service";
import { UploadExtractionListener } from "./upload-extraction.listener";
import { CanonicalReuseService } from "./canonical-reuse.service";
import { RetentionService } from "./retention.service";

/// Document Engine (brief §5, §10) — now the only document-processing
/// pipeline in this repo (the legacy Document/Event-based one was removed,
/// brief §2/§17). Reuses DocumentValidationService (FileValidationModule),
/// NotificationsService (NotificationsModule) and ConsentService
/// (ConsentModule, brief §14's consent hook) rather than duplicating any of
/// them.
@Module({
  imports: [ProvidersModule, FileValidationModule, NotificationsModule, ConsentModule],
  controllers: [UploadsController],
  providers: [UploadsService, ClamAvScannerService, UploadExtractionListener, CanonicalReuseService, RetentionService],
  exports: [UploadsService, CanonicalReuseService],
})
export class UploadsModule {}
