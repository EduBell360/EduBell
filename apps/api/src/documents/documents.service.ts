import { createHash } from "node:crypto";
import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { DocumentStatus } from "@edubell/shared-types";
import { PrismaService } from "../database/prisma.service";
import { STORAGE_PREFIXES, STORAGE_PROVIDER, type StorageProvider } from "../providers/storage/storage-provider.interface";
import { QUEUE_NAMES, QUEUE_PROVIDER, type QueueProvider } from "../providers/queue/queue-provider.interface";
import { DocumentValidationService } from "./document-validation.service";
import type { DocumentResponseDto } from "./dto/document-response.dto";

interface DocumentRow {
  id: string;
  originalFilename: string;
  status: string;
  rejectionReason: string | null;
  createdAt: Date;
}

interface UploadedFile {
  buffer: Buffer;
  originalname: string;
}

/// Implements the "Client → Upload API → Validation → Quarantine Storage →
/// (scan/normalize/OCR, later parts)" pipeline (spec §20) up through
/// enqueuing the scan — DocumentValidationService owns every untrusted-input
/// check; nothing here ever trusts the client's declared MIME type or acts
/// on the file before validation passes.
@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly validation: DocumentValidationService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    @Inject(QUEUE_PROVIDER) private readonly queue: QueueProvider,
  ) {}

  async findAllForAccount(accountId: string): Promise<DocumentResponseDto[]> {
    const documents = await this.prisma.document.findMany({ where: { accountId, deletedAt: null } });
    return documents
      .map((d) => this.toResponseDto(d))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async findOneForAccount(accountId: string, documentId: string): Promise<DocumentResponseDto> {
    const document = await this.findOwned(accountId, documentId);
    return this.toResponseDto(document);
  }

  async upload(accountId: string, file: UploadedFile): Promise<DocumentResponseDto> {
    const validated = await this.validation.validate(file);
    const contentHash = createHash("sha256").update(file.buffer).digest("hex");

    // Idempotent re-upload (spec §54/§55: duplicate uploads must not create
    // duplicate work or duplicate storage objects) — the exact same bytes
    // from the exact same account just return the document that already
    // exists rather than erroring on the DB's unique constraint.
    const existing = await this.prisma.document.findFirst({ where: { accountId, contentHash } });
    if (existing) {
      return this.toResponseDto(existing);
    }

    const extension = file.originalname.split(".").pop()?.toLowerCase() ?? "bin";
    const storageKey = `${STORAGE_PREFIXES.QUARANTINE}/${accountId}/${contentHash}.${extension}`;
    await this.storage.upload({ key: storageKey, body: file.buffer, contentType: validated.detectedMimeType });

    const document = await this.prisma.document.create({
      data: {
        accountId,
        originalFilename: file.originalname,
        mimeType: validated.detectedMimeType,
        sizeBytes: BigInt(validated.sizeBytes),
        contentHash,
        storageKeyQuarantine: storageKey,
        storageKeyProcessing: null,
        storageKeyCanonical: null,
        status: DocumentStatus.QUARANTINED,
        rejectionReason: null,
        pageCount: validated.pageCount,
        deletedAt: null,
      },
    });

    // Part 18's worker-side scan needs the mime type to decide how to
    // normalize (image vs PDF) — included here rather than re-derived from
    // the storage key's extension on the worker side.
    await this.queue.enqueue(QUEUE_NAMES.DOCUMENT_SCAN_REQUESTED, {
      documentId: document.id,
      accountId,
      storageKeyQuarantine: storageKey,
      mimeType: validated.detectedMimeType,
    });

    // SCANNING is set here (not at create()) so QUARANTINED still means
    // exactly "sitting in quarantine storage, not yet sent for scanning" —
    // this optimistically assumes the enqueue above will be delivered,
    // which is fine for a dev queue with no real delay; DocumentScanCompletionListener
    // (Part 18) is what moves it past SCANNING once the worker responds.
    const scanning = await this.prisma.document.update({ where: { id: document.id }, data: { status: DocumentStatus.SCANNING } });
    return this.toResponseDto(scanning);
  }

  /// Soft-deletes every non-deleted document on the account — used only by
  /// account deletion (spec §47), never exposed as its own endpoint. Storage
  /// bytes are deliberately left alone here (no per-account bulk R2 purge
  /// implemented yet); `deletedAt` is enough to remove the documents from
  /// every account-scoped query the moment the account itself is deleted.
  async removeAllForAccount(accountId: string): Promise<number> {
    const active = await this.prisma.document.findMany({ where: { accountId, deletedAt: null } });
    for (const document of active) {
      await this.prisma.document.update({ where: { id: document.id }, data: { deletedAt: new Date() } });
    }
    return active.length;
  }

  private async findOwned(accountId: string, documentId: string): Promise<DocumentRow> {
    const document = await this.prisma.document.findUnique({ where: { id: documentId } });
    if (!document || document.accountId !== accountId || document.deletedAt) {
      throw new NotFoundException("Document not found.");
    }
    return document;
  }

  private toResponseDto(document: DocumentRow): DocumentResponseDto {
    return {
      id: document.id,
      originalFilename: document.originalFilename,
      status: document.status as DocumentResponseDto["status"],
      rejectionReason: document.rejectionReason,
      createdAt: document.createdAt,
    };
  }
}
