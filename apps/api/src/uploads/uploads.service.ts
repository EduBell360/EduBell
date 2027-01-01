import { createHash, randomUUID } from "node:crypto";
import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { FamilyItemReviewStatus, ReviewQuestionStatus, UploadStatus } from "@edubell/shared-types";
import { PrismaService } from "../database/prisma.service";
import { AppConfigService } from "../config/app-config.service";
import { STORAGE_PREFIXES, STORAGE_PROVIDER, type StorageProvider } from "../providers/storage/storage-provider.interface";
import { QUEUE_NAMES, QUEUE_PROVIDER, type QueueProvider } from "../providers/queue/queue-provider.interface";
import { DocumentValidationService } from "../file-validation/document-validation.service";
import { ClamAvScannerService } from "./clam-av-scanner.service";
import type { RequestUploadDto } from "./dto/request-upload.dto";
import type { RequestUploadResponseDto } from "./dto/request-upload-response.dto";
import type { UploadResponseDto } from "./dto/upload-response.dto";

interface UploadRow {
  id: string;
  accountId: string;
  originalFilename: string | null;
  status: string;
  rejectionReason: string | null;
  groupId: string;
  createdAt: Date;
  contentHash: string;
  rawText: string | null;
  storageKeyQuarantine: string | null;
  storageKeyProcessing: string | null;
  deletedAt: Date | null;
}

/// Brief §5 stages 1-3 + §13: direct-to-blob intake, quota/limits, L1
/// family-scoped dedup, D15 5-minute grouping. Entirely additive relative to
/// the legacy DocumentsService — writes to the new Upload/FamilyItem model,
/// never touches Document/Event. Stage 4 onward (extraction) is
/// UploadExtractionListener, triggered by the queue enqueue at the bottom
/// of confirmUpload()/uploadText().
@Injectable()
export class UploadsService {
  private readonly logger = new Logger(UploadsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly validation: DocumentValidationService,
    private readonly clamAv: ClamAvScannerService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    @Inject(QUEUE_PROVIDER) private readonly queue: QueueProvider,
  ) {}

  async findAllForAccount(accountId: string): Promise<UploadResponseDto[]> {
    const uploads = await this.prisma.upload.findMany({ where: { accountId, deletedAt: null } });
    return uploads.map((u) => this.toResponseDto(u)).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async findOneForAccount(accountId: string, uploadId: string): Promise<UploadResponseDto> {
    return this.toResponseDto(await this.findOwned(accountId, uploadId));
  }

  /// Brief §5 stage 2: Auth0 sign-in is already enforced globally
  /// (JwtAuthGuard); this covers the rest — daily quota, declared-size/page
  /// pre-check, L1 family dedup, D15 grouping — then mints the presigned PUT
  /// URL. Declared metadata is never trusted past this point: confirmUpload()
  /// re-derives everything from the real bytes.
  async requestUpload(accountId: string, dto: RequestUploadDto): Promise<RequestUploadResponseDto> {
    await this.assertChildOwned(accountId, dto.childIdHint);

    const maxBytes = this.config.get("UPLOAD_MAX_FILE_SIZE_BYTES");
    if (dto.sizeBytes > maxBytes) {
      throw new BadRequestException(`File exceeds the maximum allowed size of ${Math.floor(maxBytes / (1024 * 1024))} MB.`);
    }
    const maxPages = this.config.get("UPLOAD_MAX_PDF_PAGES");
    if (dto.pageCount && dto.pageCount > maxPages) {
      throw new BadRequestException(`PDF exceeds the maximum of ${maxPages} pages.`);
    }

    // Brief §4: 30 uploads per family per day — rolling 24h window rather
    // than a calendar-day boundary, same "simpler and equally correct"
    // precedent as NotificationsService's weekly-summary dedup window.
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    // Deleted ones count too, or deleting would be a way around the limit.
    const uploadsToday = await this.prisma.upload.count({ where: { accountId, createdAt: { gte: since } } });
    if (uploadsToday >= this.config.get("UPLOAD_DAILY_QUOTA_PER_FAMILY")) {
      throw new BadRequestException("This family has reached its daily upload limit — try again tomorrow.");
    }

    // L1 exact-hash dedup, family-scoped (brief §8 stage 3) — re-requesting
    // the same bytes reuses the existing upload instead of a new one.
    const existing = await this.findReusable(accountId, dto.contentHash);
    if (existing) {
      if (dto.childIdHint) await this.applyChildHint(accountId, existing.id, dto.childIdHint);
      return { uploadId: existing.id, uploadUrl: "", groupId: existing.groupId, expiresInSeconds: 0, alreadyUploaded: true };
    }

    // D15: screenshots from the same family within the grouping window are
    // one circular — share the most recent still-open upload's groupId.
    const windowStart = new Date(Date.now() - this.config.get("UPLOAD_GROUPING_WINDOW_SECONDS") * 1000);
    const recent = await this.prisma.upload.findFirst({
      where: { accountId, createdAt: { gte: windowStart }, deletedAt: null },
      orderBy: { createdAt: "desc" },
    });

    const extension = dto.originalFilename.split(".").pop()?.toLowerCase() ?? "bin";
    const storageKey = `${STORAGE_PREFIXES.QUARANTINE}/${accountId}/${dto.contentHash}.${extension}`;

    const upload = await this.prisma.upload.create({
      data: {
        accountId,
        originalFilename: dto.originalFilename,
        mimeType: dto.mimeType,
        sizeBytes: BigInt(dto.sizeBytes),
        contentHash: dto.contentHash,
        storageKeyQuarantine: storageKey,
        pageCount: dto.pageCount ?? null,
        status: UploadStatus.QUEUED,
        childIdHint: dto.childIdHint ?? null,
        ...(recent ? { groupId: recent.groupId } : {}),
        deletedAt: null,
      },
    });

    const expiresInSeconds = this.config.get("UPLOAD_SAS_URL_TTL_SECONDS");
    const uploadUrl = await this.storage.getSignedUrl({ key: storageKey, operation: "PUT", expiresInSeconds });

    return { uploadId: upload.id, uploadUrl, groupId: upload.groupId, expiresInSeconds, alreadyUploaded: false };
  }

  /// Brief §5 stage 2-4: called once the phone's direct PUT finishes — this
  /// app never sees the bytes until now (no storage-event webhook exists,
  /// or is needed, since the client already knows when its own PUT
  /// completed). Re-validates from the real bytes (DocumentValidationService,
  /// reused as-is — it operates on buffers, not the Document model),
  /// malware-scans, moves quarantine -> processing, then hands off to the
  /// extraction stage via the queue.
  async confirmUpload(accountId: string, uploadId: string): Promise<UploadResponseDto> {
    const upload = await this.findOwned(accountId, uploadId);
    if (upload.status !== UploadStatus.QUEUED) {
      throw new BadRequestException("This upload has already been confirmed.");
    }
    if (!upload.storageKeyQuarantine) {
      throw new BadRequestException("This upload has no file to confirm.");
    }

    let buffer: Buffer;
    try {
      buffer = await this.storage.getObject(upload.storageKeyQuarantine);
    } catch {
      throw new BadRequestException("The file was not found in storage — did the direct upload complete?");
    }

    try {
      const validated = await this.validation.validate({ buffer, originalname: upload.originalFilename ?? "file" });

      const realContentHash = createHash("sha256").update(buffer).digest("hex");
      if (realContentHash !== upload.contentHash) {
        return this.toResponseDto(
          await this.rejectUpload(upload.id, upload.storageKeyQuarantine, "The uploaded content does not match the declared file."),
        );
      }

      // Phone-side HEIC->JPEG conversion (brief §5 stage 1) isn't reachable
      // from this backend-only build pass (EduBell-Mobile is a separate
      // repo) — and Anthropic's image content blocks don't accept
      // HEIC/HEIF directly either way.
      if (validated.detectedMimeType === "image/heic" || validated.detectedMimeType === "image/heif") {
        return this.toResponseDto(
          await this.rejectUpload(
            upload.id,
            upload.storageKeyQuarantine,
            "HEIC/HEIF files need on-device conversion to JPEG before upload — please update the app.",
          ),
        );
      }

      const scan = await this.clamAv.scan(buffer);
      if (!scan.clean) {
        return this.toResponseDto(
          await this.rejectUpload(upload.id, upload.storageKeyQuarantine, scan.signature ? `Malware detected: ${scan.signature}.` : "Malware was detected in this file."),
        );
      }

      const extension = (upload.originalFilename ?? "file").split(".").pop()?.toLowerCase() ?? "bin";
      const storageKeyProcessing = `${STORAGE_PREFIXES.PROCESSING}/${accountId}/${realContentHash}.${extension}`;
      await this.storage.copy(upload.storageKeyQuarantine, storageKeyProcessing);
      await this.storage.delete(upload.storageKeyQuarantine);

      const confirmed = await this.prisma.upload.update({
        where: { id: upload.id },
        data: {
          status: UploadStatus.PROCESSING,
          mimeType: validated.detectedMimeType,
          sizeBytes: BigInt(validated.sizeBytes),
          pageCount: validated.pageCount,
          contentHash: realContentHash,
          storageKeyProcessing,
          storageKeyQuarantine: null,
        },
      });

      await this.queue.enqueue(QUEUE_NAMES.UPLOAD_PROCESS_REQUESTED, { uploadId: upload.id, accountId });

      return this.toResponseDto(confirmed);
    } catch (err) {
      if (err instanceof BadRequestException) {
        return this.toResponseDto(await this.rejectUpload(upload.id, upload.storageKeyQuarantine, err.message));
      }
      throw err;
    }
  }

  /// Paste-text entry point — mirrors DocumentsService.uploadText() exactly,
  /// just against the new model. No file, no scan stage, straight to
  /// PROCESSING and the extraction queue.
  async uploadText(accountId: string, text: string, childIdHint?: string): Promise<UploadResponseDto> {
    await this.assertChildOwned(accountId, childIdHint);

    const trimmed = text.trim();
    const contentHash = createHash("sha256").update(trimmed, "utf8").digest("hex");

    const existing = await this.findReusable(accountId, contentHash);
    if (existing) return this.toResponseDto(existing);

    const windowStart = new Date(Date.now() - this.config.get("UPLOAD_GROUPING_WINDOW_SECONDS") * 1000);
    const recent = await this.prisma.upload.findFirst({
      where: { accountId, createdAt: { gte: windowStart }, deletedAt: null },
      orderBy: { createdAt: "desc" },
    });

    const upload = await this.prisma.upload.create({
      data: {
        accountId,
        originalFilename: trimmed.length > 57 ? `${trimmed.slice(0, 57)}…` : trimmed,
        mimeType: "text/plain",
        sizeBytes: BigInt(Buffer.byteLength(trimmed, "utf8")),
        contentHash,
        rawText: trimmed,
        status: UploadStatus.PROCESSING,
        childIdHint: childIdHint ?? null,
        ...(recent ? { groupId: recent.groupId } : {}),
        deletedAt: null,
      },
    });

    await this.queue.enqueue(QUEUE_NAMES.UPLOAD_PROCESS_REQUESTED, { uploadId: upload.id, accountId });

    return this.toResponseDto(upload);
  }

  /// Brief §7: "Wrongly grouped: parent taps 'Not the same circular? Split'"
  /// — D15's automatic 5-minute grouping is a convenience default, not
  /// final; this gives this upload (and whatever's already been extracted
  /// from it) a fresh groupId of its own, detaching it from whatever it was
  /// auto-grouped with.
  async splitFromGroup(accountId: string, uploadId: string): Promise<UploadResponseDto> {
    const upload = await this.findOwned(accountId, uploadId);
    const updated = await this.prisma.upload.update({ where: { id: upload.id }, data: { groupId: randomUUID() } });
    return this.toResponseDto(updated);
  }

  /// Takes a document out of the Inbox along with its events that were never
  /// approved. Approved events are the parent's calendar, so they stay.
  async remove(accountId: string, uploadId: string): Promise<void> {
    const upload = await this.findOwned(accountId, uploadId);
    await this.prisma.familyItem.updateMany({
      where: { accountId, uploadId, deletedAt: null, reviewStatus: { not: FamilyItemReviewStatus.CONFIRMED } },
      data: { deletedAt: new Date() },
    });
    await this.retire(upload);
  }

  /// The earlier upload of the same content, if it still has something to
  /// show. One that failed, or whose events were all deleted since, is retired
  /// so that sending the file again reads it again.
  private async findReusable(accountId: string, contentHash: string): Promise<UploadRow | null> {
    const existing = await this.prisma.upload.findFirst({ where: { accountId, contentHash, deletedAt: null } });
    if (!existing) return null;
    const finished = ([UploadStatus.REVIEW_REQUIRED, UploadStatus.COMPLETED, UploadStatus.FAILED, UploadStatus.REJECTED] as string[]).includes(existing.status);
    if (!finished || (await this.prisma.familyItem.findFirst({ where: { uploadId: existing.id, deletedAt: null } }))) return existing;
    await this.retire(existing);
    return null;
  }

  /// (accountId, contentHash) is unique in the database for deleted rows too,
  /// so the hash is released for the next upload of the same content.
  private async retire(upload: UploadRow): Promise<void> {
    for (const key of [upload.storageKeyQuarantine, upload.storageKeyProcessing]) {
      if (!key) continue;
      // eslint-disable-next-line no-await-in-loop -- at most two
      await this.storage.delete(key).catch((error) => {
        this.logger.warn(`Failed to delete blob ${key} for removed upload ${upload.id}: ${error instanceof Error ? error.message : String(error)}`);
      });
    }
    await this.prisma.upload.update({
      where: { id: upload.id },
      data: {
        deletedAt: new Date(),
        contentHash: `${upload.contentHash}:deleted:${upload.id}`,
        rawText: null,
        storageKeyQuarantine: null,
        storageKeyProcessing: null,
      },
    });
  }

  /// Account deletion (brief §5 stage 8.2: "delete all family data (files,
  /// items, profile) within a fixed time limit") — unlike the nightly
  /// retention job (RetentionService), which only purges raw bytes once
  /// they're older than RAW_RETENTION_DAYS, an account deletion request
  /// purges every one of this account's blobs immediately (the simplest
  /// reading of "a fixed time limit": zero wait), then soft-deletes the row.
  /// family_items are deliberately left untouched here, mirroring
  /// ParentsService.deleteSelf()'s own doc comment for children.
  async removeAllForAccount(accountId: string): Promise<number> {
    const active = await this.prisma.upload.findMany({ where: { accountId, deletedAt: null } });
    for (const upload of active) {
      for (const key of [upload.storageKeyQuarantine, upload.storageKeyProcessing] as const) {
        if (!key) continue;
        // eslint-disable-next-line no-await-in-loop -- bounded by one account's own upload count, not a hot path
        await this.storage.delete(key).catch((error) => {
          this.logger.warn(`Failed to delete blob ${key} for deleted account ${accountId}: ${error instanceof Error ? error.message : String(error)}`);
        });
      }
      // eslint-disable-next-line no-await-in-loop
      await this.prisma.upload.update({
        where: { id: upload.id },
        data: { deletedAt: new Date(), storageKeyQuarantine: null, storageKeyProcessing: null },
      });
    }
    return active.length;
  }

  private async rejectUpload(uploadId: string, storageKeyQuarantine: string, reason: string): Promise<UploadRow> {
    await this.storage.delete(storageKeyQuarantine).catch((error) => {
      this.logger.warn(`Failed to delete quarantine object for rejected upload ${uploadId}: ${error instanceof Error ? error.message : String(error)}`);
    });
    return this.prisma.upload.update({
      where: { id: uploadId },
      data: { status: UploadStatus.REJECTED, rejectionReason: reason, storageKeyQuarantine: null },
    });
  }

  /// The same file sent again, now with a child picked: give that child the
  /// events still waiting for review that have none. Events with an open
  /// question keep it, and confirmed events are never touched.
  private async applyChildHint(accountId: string, uploadId: string, childId: string): Promise<void> {
    await this.prisma.upload.update({ where: { id: uploadId }, data: { childIdHint: childId } });
    const items = await this.prisma.familyItem.findMany({
      where: { accountId, uploadId, childId: null, reviewStatus: FamilyItemReviewStatus.PENDING_REVIEW, deletedAt: null },
    });
    const open = await this.prisma.reviewQuestion.findMany({
      where: { familyItemId: { in: items.map((i) => i.id) }, status: ReviewQuestionStatus.OPEN },
    });
    const blocked = new Set(open.map((q) => q.familyItemId));
    const ids = items.map((i) => i.id).filter((id) => !blocked.has(id));
    await this.prisma.familyItem.updateMany({ where: { id: { in: ids } }, data: { childId } });
  }

  private async assertChildOwned(accountId: string, childId: string | undefined): Promise<void> {
    if (!childId) return;
    const child = await this.prisma.child.findUnique({ where: { id: childId } });
    if (!child || child.accountId !== accountId || child.deletedAt) {
      throw new NotFoundException("childIdHint does not reference a child you own.");
    }
  }

  private async findOwned(accountId: string, uploadId: string): Promise<UploadRow> {
    const upload = await this.prisma.upload.findUnique({ where: { id: uploadId } });
    if (!upload || upload.accountId !== accountId || upload.deletedAt) {
      throw new NotFoundException("Upload not found.");
    }
    return upload;
  }

  /// EduBell-Mobile's Processing Status screen — the old /documents/:id/
  /// reprocess equivalent, for an Upload stuck in FAILED. Re-enqueues the
  /// same bytes rather than requiring a fresh upload, reusing the exact
  /// enqueue call confirmUpload() makes once a file is validated; only
  /// valid once storageKeyProcessing still exists (retention's nightly
  /// purge eventually clears it — see RetentionService — past which point
  /// there's nothing left to re-read and the parent must re-upload).
  async retry(accountId: string, uploadId: string): Promise<UploadResponseDto> {
    const upload = await this.findOwned(accountId, uploadId);
    if (upload.status !== UploadStatus.FAILED) {
      throw new BadRequestException("Only a failed upload can be retried.");
    }
    // Mirrors buildExtractionRequest()'s own source-of-truth check — a
    // paste-text upload has rawText and no storage keys at all, a file
    // upload has storageKeyProcessing and no rawText; either is enough to
    // reprocess without a fresh upload. Neither survives RetentionService's
    // nightly purge of a FAILED upload's raw bytes past RAW_RETENTION_DAYS.
    if (!upload.rawText && !upload.storageKeyProcessing) {
      throw new BadRequestException("This upload's content is no longer available — please re-upload it.");
    }

    const retried = await this.prisma.upload.update({
      where: { id: upload.id },
      data: { status: UploadStatus.PROCESSING, rejectionReason: null },
    });

    await this.queue.enqueue(QUEUE_NAMES.UPLOAD_PROCESS_REQUESTED, { uploadId: upload.id, accountId });

    return this.toResponseDto(retried);
  }

  private toResponseDto(upload: UploadRow): UploadResponseDto {
    return {
      id: upload.id,
      status: upload.status as UploadResponseDto["status"],
      groupId: upload.groupId,
      rejectionReason: upload.rejectionReason,
      originalFilename: upload.originalFilename,
      createdAt: upload.createdAt,
    };
  }
}
