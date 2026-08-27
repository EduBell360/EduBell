import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { ConfidenceOutcome, DocumentStatus } from "@edubell/shared-types";
import { PrismaService } from "../../database/prisma.service";
import { AuditLogService } from "../../audit/audit-log.service";
import { STORAGE_PROVIDER, type StorageProvider } from "../../providers/storage/storage-provider.interface";
import type { Paginated, PaginationQueryDto } from "../dto/pagination.dto";
import type { AdminCaller } from "../users/admin-users.service";
import type {
  AdminDocumentDetailDto,
  AdminDocumentSearchQueryDto,
  AdminDocumentSummaryDto,
  AdminEventLinkDto,
  AdminProcessingJobDto,
  AdminSignedUrlDto,
} from "./dto/admin-document.dto";

const REVIEW_QUEUE_STATUSES: string[] = [DocumentStatus.REVIEW_REQUIRED, DocumentStatus.FAILED];

/// Trust & Safety's "suspicious uploads" list (Module 8 of the admin build
/// plan) — documents a human should look at because they were actively
/// blocked, not merely stuck mid-pipeline (that's findReviewQueue's job).
const SUSPICIOUS_UPLOAD_STATUSES: string[] = [DocumentStatus.REJECTED, DocumentStatus.QUARANTINED];

/// A signed-URL request always leaks the ability to view a parent's raw,
/// unredacted uploaded document — 300s matches the expiry the parent-facing
/// path would use for the same operation (spec §21).
const SIGNED_URL_EXPIRY_SECONDS = 300;

interface DocumentRow {
  id: string;
  accountId: string;
  originalFilename: string;
  mimeType: string;
  status: string;
  rejectionReason: string | null;
  pageCount: number | null;
  storageKeyCanonical: string | null;
  storageKeyProcessing: string | null;
  createdAt: Date;
  deletedAt: Date | null;
}

interface ProcessingJobRow {
  id: string;
  stage: string;
  attemptCount: number;
  status: string;
  errorMessage: string | null;
  ocrConfidence: unknown;
  aiModel: string | null;
  aiPromptVersion: string | null;
  aiSchemaVersion: string | null;
  startedAt: Date | null;
  completedAt: Date | null;
}

interface EventLinkRow {
  id: string;
  title: string;
  confidenceOutcome: string | null;
}

/// Documents/Uploads (Phase 2, Module 4 of the admin build plan).
/// findAll/findReviewQueue/findOne are routine browsing (not audited);
/// getOriginalSignedUrl is the one sensitive-read path in this module and is
/// always audited *before* returning the URL, matching AdminUsersService's
/// revealPii ordering (in case the client disconnects right after).
@Injectable()
export class AdminDocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  async findAll(query: AdminDocumentSearchQueryDto): Promise<Paginated<AdminDocumentSummaryDto>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const where: Record<string, unknown> = { deletedAt: null };
    if (query.status) where.status = query.status;
    if (query.accountId) where.accountId = query.accountId;
    if (query.createdFrom || query.createdTo) {
      where.createdAt = {
        ...(query.createdFrom ? { gt: new Date(query.createdFrom) } : {}),
        ...(query.createdTo ? { lt: new Date(query.createdTo) } : {}),
      };
    }

    return this.paginatedSummaries(where, page, pageSize);
  }

  /// Dedicated endpoint (not just the general filter) for the hardcoded
  /// status IN (REVIEW_REQUIRED, FAILED) queue — the one list an admin
  /// reviewing stuck/problem documents actually wants to land on.
  async findReviewQueue(query: PaginationQueryDto): Promise<Paginated<AdminDocumentSummaryDto>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const where: Record<string, unknown> = { deletedAt: null, status: { in: REVIEW_QUEUE_STATUSES } };
    return this.paginatedSummaries(where, page, pageSize);
  }

  /// Dedicated endpoint (mirrors findReviewQueue's shape exactly) for the
  /// hardcoded status IN (REJECTED, QUARANTINED) filter — backs Trust &
  /// Safety's "suspicious uploads" screen (AdminTrustSafetyService delegates
  /// here rather than reimplementing this query).
  async findSuspiciousUploads(query: PaginationQueryDto): Promise<Paginated<AdminDocumentSummaryDto>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const where: Record<string, unknown> = { deletedAt: null, status: { in: SUSPICIOUS_UPLOAD_STATUSES } };
    return this.paginatedSummaries(where, page, pageSize);
  }

  /// Nests every DocumentProcessingJob row for the document (currently just
  /// one, stage="BUSINESS_RULES" — see AdminProcessingJobDto's doc comment)
  /// and every Event whose sourceDocumentId points back at it.
  async findOne(documentId: string): Promise<AdminDocumentDetailDto> {
    const document = await this.getDocumentOrThrow(documentId);

    const [jobs, events] = await Promise.all([
      this.prisma.documentProcessingJob.findMany({ where: { documentId } }),
      this.prisma.event.findMany({ where: { sourceDocumentId: documentId, deletedAt: null } }),
    ]);

    return {
      ...this.toSummaryDto(document),
      processingJobs: (jobs as ProcessingJobRow[]).map((job) => this.toProcessingJobDto(job)),
      linkedEvents: (events as EventLinkRow[]).map((event) => this.toEventLinkDto(event)),
    };
  }

  /// Always audits ADMIN_VIEWED_DOCUMENT_ORIGINAL *before* returning the
  /// URL — logged first in case the client disconnects right after (same
  /// ordering rationale as AdminUsersService.revealPii's ADMIN_VIEWED_PII).
  async getOriginalSignedUrl(documentId: string, admin: AdminCaller): Promise<AdminSignedUrlDto> {
    const document = await this.getDocumentOrThrow(documentId);
    const storageKey = document.storageKeyCanonical ?? document.storageKeyProcessing;
    if (!storageKey) {
      throw new NotFoundException("Document has no stored original to view.");
    }

    await this.auditLog.record({
      actorType: "ADMIN",
      actorId: admin.id ?? admin.email,
      action: "ADMIN_VIEWED_DOCUMENT_ORIGINAL",
      entityType: "Document",
      entityId: documentId,
      metadata: { role: admin.role },
    });

    const url = await this.storage.getSignedUrl({
      key: storageKey,
      operation: "GET",
      expiresInSeconds: SIGNED_URL_EXPIRY_SECONDS,
    });

    return { url, expiresInSeconds: SIGNED_URL_EXPIRY_SECONDS };
  }

  private async paginatedSummaries(
    where: Record<string, unknown>,
    page: number,
    pageSize: number,
  ): Promise<Paginated<AdminDocumentSummaryDto>> {
    const [total, documents] = await Promise.all([
      this.prisma.document.count({ where }),
      this.prisma.document.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      items: (documents as DocumentRow[]).map((document) => this.toSummaryDto(document)),
      total,
      page,
      pageSize,
    };
  }

  /// Matches the codebase-wide convention: never distinguish "doesn't
  /// exist" from "exists but soft-deleted" — both 404 identically.
  private async getDocumentOrThrow(documentId: string): Promise<DocumentRow> {
    const document = (await this.prisma.document.findFirst({ where: { id: documentId, deletedAt: null } })) as DocumentRow | null;
    if (!document) throw new NotFoundException("Document not found.");
    return document;
  }

  private toSummaryDto(document: DocumentRow): AdminDocumentSummaryDto {
    return {
      id: document.id,
      accountId: document.accountId,
      originalFilename: document.originalFilename,
      mimeType: document.mimeType,
      status: document.status as DocumentStatus,
      rejectionReason: document.rejectionReason,
      pageCount: document.pageCount,
      createdAt: document.createdAt,
    };
  }

  private toProcessingJobDto(job: ProcessingJobRow): AdminProcessingJobDto {
    return {
      id: job.id,
      stage: job.stage,
      attemptCount: job.attemptCount,
      status: job.status,
      errorMessage: job.errorMessage,
      ocrConfidence: job.ocrConfidence == null ? null : Number(job.ocrConfidence),
      aiModel: job.aiModel,
      aiPromptVersion: job.aiPromptVersion,
      aiSchemaVersion: job.aiSchemaVersion,
      startedAt: job.startedAt,
      completedAt: job.completedAt,
    };
  }

  private toEventLinkDto(event: EventLinkRow): AdminEventLinkDto {
    return {
      id: event.id,
      title: event.title,
      confidenceOutcome: (event.confidenceOutcome as ConfidenceOutcome | null) ?? null,
    };
  }
}
