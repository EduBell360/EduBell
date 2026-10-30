import { createHash } from "node:crypto";
import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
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
  storageKeyQuarantine: string | null;
  mimeType: string;
  rawText: string | null;
}

// A document already mid-pipeline has no well-defined "reprocess" — the
// worker is either about to publish a completion for it already, or hasn't
// even scanned it yet, and re-enqueuing on top of that risks two scans/
// extractions racing over the same document.
const IN_FLIGHT_STATUSES = new Set<string>([
  DocumentStatus.QUARANTINED,
  DocumentStatus.SCANNING,
  DocumentStatus.READY_FOR_PROCESSING,
  DocumentStatus.PROCESSING,
]);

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

  /// The Inbox tab needs a per-document event count so a row can say "3
  /// events to review" without a second round trip per document — a single
  /// batched fetch + JS reduce rather than N+1 queries, and rather than a
  /// real `groupBy` (FakePrismaService has no groupBy support today, and
  /// this app's per-account document/event volumes don't warrant one).
  async findAllForAccount(accountId: string): Promise<DocumentResponseDto[]> {
    const documents = await this.prisma.document.findMany({ where: { accountId, deletedAt: null } });
    const documentIds = documents.map((d) => d.id);
    const events = documentIds.length
      ? await this.prisma.event.findMany({ where: { sourceDocumentId: { in: documentIds }, deletedAt: null } })
      : [];
    const counts = new Map<string, { pendingReviewCount: number; activeEventsCount: number }>();
    for (const event of events) {
      if (!event.sourceDocumentId) continue;
      const entry = counts.get(event.sourceDocumentId) ?? { pendingReviewCount: 0, activeEventsCount: 0 };
      if (event.status === "PENDING_REVIEW") entry.pendingReviewCount += 1;
      else if (event.status === "ACTIVE") entry.activeEventsCount += 1;
      counts.set(event.sourceDocumentId, entry);
    }

    return documents
      .map((d) => this.toResponseDto(d, counts.get(d.id)))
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

  /// Paste-text entry point — models pasted text as a Document with no file
  /// behind it at all, so it can reuse every downstream stage (business
  /// rules, review screen, event history) unchanged. There's nothing to
  /// malware-scan, so this skips QUARANTINED/SCANNING entirely and enqueues
  /// straight to DOCUMENT_PROCESS_REQUESTED, mirroring exactly what
  /// DocumentScanCompletionListener does on a clean scan result (children
  /// lookup, then READY_FOR_PROCESSING -> PROCESSING) — just done
  /// synchronously here since there's no async scan step to wait for.
  async uploadText(accountId: string, text: string): Promise<DocumentResponseDto> {
    const trimmed = text.trim();
    const contentHash = createHash("sha256").update(trimmed, "utf8").digest("hex");

    // Same per-account content-hash dedup as upload() — pasting the exact
    // same text twice returns the existing document rather than doing new work.
    const existing = await this.prisma.document.findFirst({ where: { accountId, contentHash } });
    if (existing) {
      return this.toResponseDto(existing);
    }

    // Rendered as the big heading on the mobile status screen, so a
    // meaningful-per-paste snippet is far more useful there than a repeated
    // generic literal.
    const originalFilename = trimmed.length > 57 ? `${trimmed.slice(0, 57)}…` : trimmed;

    const document = await this.prisma.document.create({
      data: {
        accountId,
        originalFilename,
        mimeType: "text/plain",
        sizeBytes: BigInt(Buffer.byteLength(trimmed, "utf8")),
        contentHash,
        rawText: trimmed,
        storageKeyQuarantine: null,
        storageKeyProcessing: null,
        storageKeyCanonical: null,
        status: DocumentStatus.READY_FOR_PROCESSING,
        rejectionReason: null,
        pageCount: null,
        deletedAt: null,
      },
    });

    const children = await this.prisma.child.findMany({
      where: { accountId, deletedAt: null },
      select: { firstName: true, grade: true },
    });

    await this.queue.enqueue(QUEUE_NAMES.DOCUMENT_PROCESS_REQUESTED, {
      documentId: document.id,
      accountId,
      rawText: trimmed,
      children: children.map((child) => ({ firstName: child.firstName, grade: child.grade })),
    });

    const processing = await this.prisma.document.update({ where: { id: document.id }, data: { status: DocumentStatus.PROCESSING } });
    return this.toResponseDto(processing);
  }

  /// Re-runs the scan/OCR/AI pipeline against the exact bytes already sitting
  /// in quarantine storage — no re-upload needed. Exists because content-hash
  /// dedup (upload(), above) means re-uploading the identical file just
  /// returns the existing, already-terminal document rather than doing any
  /// new work — confirmed as a real point of confusion testing this against
  /// a real document (re-uploading the same PDF after deleting its events
  /// silently no-opped, since dedup returned the already-COMPLETED document
  /// untouched). This is the deliberate way to force a fresh run: same
  /// storage object, no re-validation, straight back into SCANNING.
  ///
  /// Existing events aren't touched here — BusinessRulesService's own
  /// per-title dedup guard (sourceDocumentId + childId + title) already
  /// prevents a rerun from duplicating anything it already created,
  /// confirmed/kept or not.
  async reprocess(accountId: string, documentId: string): Promise<DocumentResponseDto> {
    const document = await this.findOwned(accountId, documentId);
    if (IN_FLIGHT_STATUSES.has(document.status)) {
      throw new BadRequestException("This document is still being processed — wait for it to finish before reprocessing.");
    }

    // A pasted-text document has no file/storage object to re-scan — go
    // straight back to DOCUMENT_PROCESS_REQUESTED, same as uploadText().
    if (document.rawText) {
      const children = await this.prisma.child.findMany({
        where: { accountId, deletedAt: null },
        select: { firstName: true, grade: true },
      });
      await this.queue.enqueue(QUEUE_NAMES.DOCUMENT_PROCESS_REQUESTED, {
        documentId: document.id,
        accountId,
        rawText: document.rawText,
        children: children.map((child) => ({ firstName: child.firstName, grade: child.grade })),
      });
      const processing = await this.prisma.document.update({
        where: { id: document.id },
        data: { status: DocumentStatus.PROCESSING, rejectionReason: null },
      });
      return this.toResponseDto(processing);
    }

    if (!document.storageKeyQuarantine) {
      throw new BadRequestException("This document's original file is no longer available to reprocess.");
    }

    await this.queue.enqueue(QUEUE_NAMES.DOCUMENT_SCAN_REQUESTED, {
      documentId: document.id,
      accountId,
      storageKeyQuarantine: document.storageKeyQuarantine,
      mimeType: document.mimeType,
    });

    const scanning = await this.prisma.document.update({
      where: { id: document.id },
      data: { status: DocumentStatus.SCANNING, rejectionReason: null },
    });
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

  private toResponseDto(
    document: DocumentRow,
    counts?: { pendingReviewCount: number; activeEventsCount: number },
  ): DocumentResponseDto {
    return {
      id: document.id,
      originalFilename: document.originalFilename,
      status: document.status as DocumentResponseDto["status"],
      rejectionReason: document.rejectionReason,
      createdAt: document.createdAt,
      pendingReviewCount: counts?.pendingReviewCount ?? 0,
      activeEventsCount: counts?.activeEventsCount ?? 0,
    };
  }
}
