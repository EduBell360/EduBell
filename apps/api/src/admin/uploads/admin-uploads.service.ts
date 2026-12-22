import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { UploadStatus } from "@edubell/shared-types";
import { PrismaService } from "../../database/prisma.service";
import { AuditLogService } from "../../audit/audit-log.service";
import { STORAGE_PROVIDER, type StorageProvider } from "../../providers/storage/storage-provider.interface";
import type { Paginated, PaginationQueryDto } from "../dto/pagination.dto";
import type { AdminCaller } from "../users/admin-users.service";
import type {
  AdminExtractionRunDto,
  AdminFamilyItemLinkDto,
  AdminUploadDetailDto,
  AdminUploadSearchQueryDto,
  AdminUploadSummaryDto,
  AdminSignedUrlDto,
} from "./dto/admin-upload.dto";

const REVIEW_QUEUE_STATUSES: string[] = [UploadStatus.REVIEW_REQUIRED, UploadStatus.FAILED];

/// Trust & Safety's "suspicious uploads" list (Module 8 of the admin build
/// plan) — uploads a human should look at because they were actively
/// blocked (malware/content-mismatch rejection), not merely stuck
/// mid-pipeline (that's findReviewQueue's job). No QUARANTINED-equivalent
/// status exists in the new pipeline (malware scanning is synchronous
/// inside UploadsService.confirmUpload, not an async hold state).
const SUSPICIOUS_UPLOAD_STATUSES: string[] = [UploadStatus.REJECTED];

/// A signed-URL request always leaks the ability to view a parent's raw,
/// unredacted uploaded document — 300s matches the expiry the parent-facing
/// path would use for the same operation (spec §21).
const SIGNED_URL_EXPIRY_SECONDS = 300;

interface UploadRow {
  id: string;
  accountId: string;
  originalFilename: string | null;
  mimeType: string | null;
  status: string;
  rejectionReason: string | null;
  pageCount: number | null;
  storageKeyProcessing: string | null;
  createdAt: Date;
  deletedAt: Date | null;
}

interface ExtractionRunRow {
  id: string;
  model: string;
  promptVersion: string;
  escalated: boolean;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  latencyMs: number;
  createdAt: Date;
}

interface FamilyItemLinkRow {
  id: string;
  title: string;
  reviewStatus: string;
}

/// Uploads (Document Engine replacement for the old Documents/Uploads admin
/// screen, Phase 2 Module 4 of the admin build plan) — findAll/
/// findReviewQueue/findOne are routine browsing (not audited);
/// getOriginalSignedUrl is the one sensitive-read path in this module and is
/// always audited *before* returning the URL, matching AdminUsersService's
/// revealPii ordering (in case the client disconnects right after).
@Injectable()
export class AdminUploadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  async findAll(query: AdminUploadSearchQueryDto): Promise<Paginated<AdminUploadSummaryDto>> {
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
  /// reviewing stuck/problem uploads actually wants to land on.
  async findReviewQueue(query: PaginationQueryDto): Promise<Paginated<AdminUploadSummaryDto>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const where: Record<string, unknown> = { deletedAt: null, status: { in: REVIEW_QUEUE_STATUSES } };
    return this.paginatedSummaries(where, page, pageSize);
  }

  /// Dedicated endpoint (mirrors findReviewQueue's shape exactly) for the
  /// hardcoded status IN (REJECTED) filter — backs Trust & Safety's
  /// "suspicious uploads" screen (AdminTrustSafetyService delegates here
  /// rather than reimplementing this query).
  async findSuspiciousUploads(query: PaginationQueryDto): Promise<Paginated<AdminUploadSummaryDto>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const where: Record<string, unknown> = { deletedAt: null, status: { in: SUSPICIOUS_UPLOAD_STATUSES } };
    return this.paginatedSummaries(where, page, pageSize);
  }

  /// Nests every ExtractionRun row for the upload and every FamilyItem whose
  /// uploadId points back at it.
  async findOne(uploadId: string): Promise<AdminUploadDetailDto> {
    const upload = await this.getUploadOrThrow(uploadId);

    const [runs, items] = await Promise.all([
      this.prisma.extractionRun.findMany({ where: { uploadId } }),
      this.prisma.familyItem.findMany({ where: { uploadId, deletedAt: null } }),
    ]);

    return {
      ...this.toSummaryDto(upload),
      extractionRuns: (runs as ExtractionRunRow[]).map((run) => this.toExtractionRunDto(run)),
      linkedFamilyItems: (items as FamilyItemLinkRow[]).map((item) => this.toFamilyItemLinkDto(item)),
    };
  }

  /// Always audits ADMIN_VIEWED_DOCUMENT_ORIGINAL *before* returning the
  /// URL — logged first in case the client disconnects right after (same
  /// ordering rationale as AdminUsersService.revealPii's ADMIN_VIEWED_PII).
  async getOriginalSignedUrl(uploadId: string, admin: AdminCaller): Promise<AdminSignedUrlDto> {
    const upload = await this.getUploadOrThrow(uploadId);
    if (!upload.storageKeyProcessing) {
      throw new NotFoundException("Upload has no stored original to view.");
    }

    await this.auditLog.record({
      actorType: "ADMIN",
      actorId: admin.id ?? admin.email,
      action: "ADMIN_VIEWED_DOCUMENT_ORIGINAL",
      entityType: "Upload",
      entityId: uploadId,
      metadata: { role: admin.role },
    });

    const url = await this.storage.getSignedUrl({
      key: upload.storageKeyProcessing,
      operation: "GET",
      expiresInSeconds: SIGNED_URL_EXPIRY_SECONDS,
    });

    return { url, expiresInSeconds: SIGNED_URL_EXPIRY_SECONDS };
  }

  private async paginatedSummaries(
    where: Record<string, unknown>,
    page: number,
    pageSize: number,
  ): Promise<Paginated<AdminUploadSummaryDto>> {
    const [total, uploads] = await Promise.all([
      this.prisma.upload.count({ where }),
      this.prisma.upload.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      items: (uploads as UploadRow[]).map((upload) => this.toSummaryDto(upload)),
      total,
      page,
      pageSize,
    };
  }

  /// Matches the codebase-wide convention: never distinguish "doesn't
  /// exist" from "exists but soft-deleted" — both 404 identically.
  private async getUploadOrThrow(uploadId: string): Promise<UploadRow> {
    const upload = (await this.prisma.upload.findFirst({ where: { id: uploadId, deletedAt: null } })) as UploadRow | null;
    if (!upload) throw new NotFoundException("Upload not found.");
    return upload;
  }

  private toSummaryDto(upload: UploadRow): AdminUploadSummaryDto {
    return {
      id: upload.id,
      accountId: upload.accountId,
      originalFilename: upload.originalFilename,
      mimeType: upload.mimeType,
      status: upload.status as UploadStatus,
      rejectionReason: upload.rejectionReason,
      pageCount: upload.pageCount,
      createdAt: upload.createdAt,
    };
  }

  private toExtractionRunDto(run: ExtractionRunRow): AdminExtractionRunDto {
    return {
      id: run.id,
      model: run.model,
      promptVersion: run.promptVersion,
      escalated: run.escalated,
      inputTokens: run.inputTokens,
      outputTokens: run.outputTokens,
      cachedTokens: run.cachedTokens,
      latencyMs: run.latencyMs,
      createdAt: run.createdAt,
    };
  }

  private toFamilyItemLinkDto(item: FamilyItemLinkRow): AdminFamilyItemLinkDto {
    return {
      id: item.id,
      title: item.title,
      reviewStatus: item.reviewStatus as AdminFamilyItemLinkDto["reviewStatus"],
    };
  }
}
