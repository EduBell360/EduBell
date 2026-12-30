import { Injectable, NotFoundException } from "@nestjs/common";
import { ConsentStatus } from "@edubell/shared-types";
import { PrismaService } from "../database/prisma.service";
import { AuditLogService } from "../audit/audit-log.service";
import type { GrantConsentDto } from "./dto/grant-consent.dto";
import type { WithdrawConsentDto } from "./dto/withdraw-consent.dto";
import type { ConsentRecordResponseDto } from "./dto/consent-record-response.dto";

interface ConsentRow {
  id: string;
  consentType: string;
  version: string;
  purpose: string;
  status: string;
  grantedAt: Date;
  withdrawnAt: Date | null;
}

/// Brief §14 consent hook: the one consentType the Document Engine pipeline
/// itself checks before sending an upload's content to a third-party AI
/// vendor (Claude or, D2, Bedrock) — every other consentType stays the
/// opaque, caller-supplied string this module has always treated it as.
export const DOCUMENT_AI_PROCESSING_CONSENT_TYPE = "ai_document_processing";

/// Technical foundation for consent tracking (spec §47) — every method scoped
/// to the server-resolved accountId (Business Rule 14, spec §48), same
/// pattern as every other feature module. This does not encode or interpret
/// legal policy; `consentType`/`version`/`purpose` are opaque, caller-supplied
/// strings so new consent categories never require a migration or a code
/// change here.
@Injectable()
export class ConsentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  /// Full history, most recent first — a parent may have granted, withdrawn,
  /// and re-granted the same consentType across app versions/policy updates;
  /// each is its own immutable row (spec §47: timestamp + status per record).
  async listForAccount(accountId: string): Promise<ConsentRecordResponseDto[]> {
    const records = await this.prisma.consentRecord.findMany({
      where: { accountId },
      orderBy: { grantedAt: "desc" },
    });
    return records.map((r) => this.toResponseDto(r));
  }

  async grant(accountId: string, dto: GrantConsentDto): Promise<ConsentRecordResponseDto> {
    // grantedAt is intentionally omitted — the schema's `@default(now())`
    // populates it, exactly like every other created/timestamp column in
    // this codebase (never set explicitly at the call site).
    const record = await this.prisma.consentRecord.create({
      data: {
        accountId,
        consentType: dto.consentType,
        version: dto.version,
        purpose: dto.purpose,
        status: ConsentStatus.GRANTED,
        withdrawnAt: null,
      },
    });

    await this.auditLog.record({
      actorType: "PARENT",
      actorId: accountId,
      action: "CONSENT_GRANTED",
      entityType: "ConsentRecord",
      entityId: record.id,
      metadata: { consentType: dto.consentType, version: dto.version },
    });

    return this.toResponseDto(record);
  }

  /// Withdraws the most recently granted, not-yet-withdrawn record for this
  /// consentType — never a hard delete (spec §47 names "withdrawal" as its
  /// own tracked status/timestamp, not row removal). Throws if there is
  /// nothing active to withdraw, rather than silently no-opping, so a client
  /// bug (e.g. withdrawing a type that was never granted) is visible.
  async withdraw(accountId: string, dto: WithdrawConsentDto): Promise<ConsentRecordResponseDto> {
    const active = await this.prisma.consentRecord.findFirst({
      where: { accountId, consentType: dto.consentType, status: ConsentStatus.GRANTED },
      orderBy: { grantedAt: "desc" },
    });
    if (!active) {
      throw new NotFoundException(`No active consent found for "${dto.consentType}".`);
    }

    const withdrawn = await this.prisma.consentRecord.update({
      where: { id: active.id },
      data: { status: ConsentStatus.WITHDRAWN, withdrawnAt: new Date() },
    });

    await this.auditLog.record({
      actorType: "PARENT",
      actorId: accountId,
      action: "CONSENT_WITHDRAWN",
      entityType: "ConsentRecord",
      entityId: withdrawn.id,
      metadata: { consentType: dto.consentType },
    });

    return this.toResponseDto(withdrawn);
  }

  /// Brief §14: "wire the existing ConsentRecord model into the upload/
  /// account flows" — UploadExtractionListener's gate before any upload's
  /// content reaches a third-party AI provider. The in-app consent notice
  /// itself is phone-side UI (out of reach from this backend-only build
  /// pass, see EduBell-Mobile) and every existing account predates this
  /// check, so "no record at all" is treated as the default implicit
  /// consent an in-app notice shown at signup would represent — blocking
  /// only once a record for this consentType exists and its most recent
  /// status is explicitly WITHDRAWN is the one concretely-stated,
  /// real behaviour here: "stored consent records, withdrawal option".
  async hasActiveConsent(accountId: string, consentType: string): Promise<boolean> {
    const latest = await this.prisma.consentRecord.findFirst({
      where: { accountId, consentType },
      orderBy: { grantedAt: "desc" },
    });
    return latest?.status !== ConsentStatus.WITHDRAWN;
  }

  private toResponseDto(record: ConsentRow): ConsentRecordResponseDto {
    return {
      id: record.id,
      consentType: record.consentType,
      version: record.version,
      purpose: record.purpose,
      status: record.status as ConsentRecordResponseDto["status"],
      grantedAt: record.grantedAt,
      withdrawnAt: record.withdrawnAt,
    };
  }
}
