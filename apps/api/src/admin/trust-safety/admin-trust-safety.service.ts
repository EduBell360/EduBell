import { Injectable } from "@nestjs/common";
import { AccountStatus } from "@edubell/shared-types";
import type { Paginated, PaginationQueryDto } from "../dto/pagination.dto";
import { AdminDocumentsService } from "../documents/admin-documents.service";
import type { AdminDocumentSummaryDto } from "../documents/dto/admin-document.dto";
import { AdminUsersService, type AdminCaller } from "../users/admin-users.service";
import type { AdminAccountDetailDto, AdminAccountSummaryDto, SuspendAccountDto } from "../users/dto/admin-account.dto";
import { AdminAuditLogReaderService } from "../audit/admin-audit-log-reader.service";
import type { AdminAuditLogEntryDto } from "../audit/dto/admin-audit-log-entry.dto";

const RATE_LIMIT_EXCEEDED_ACTION = "RATE_LIMIT_EXCEEDED";

/// Trust & Safety (Phase 5, Module 8 of the admin build plan) — deliberately
/// compositional, not a new mechanism: every method here is a thin
/// fixed-filter delegation to a sibling module's own service, reusing its
/// query logic and DTOs rather than duplicating either. suspendAccount/
/// reactivateAccount exist purely for discoverability from this module's
/// controller ("the natural place an admin looks for 'block this user'") —
/// they carry the exact same audit behavior as AdminUsersService's own
/// suspend/reactivate routes since they call the same service methods.
@Injectable()
export class AdminTrustSafetyService {
  constructor(
    private readonly adminDocumentsService: AdminDocumentsService,
    private readonly adminAuditLogReaderService: AdminAuditLogReaderService,
    private readonly adminUsersService: AdminUsersService,
  ) {}

  /// Delegates to AdminDocumentsService.findSuspiciousUploads, which
  /// hardcodes status IN (REJECTED, QUARANTINED) — the same
  /// paginatedSummaries query logic as findReviewQueue, just a different
  /// fixed status list.
  getSuspiciousUploads(query: PaginationQueryDto): Promise<Paginated<AdminDocumentSummaryDto>> {
    return this.adminDocumentsService.findSuspiciousUploads(query);
  }

  /// Delegates to AdminAuditLogReaderService.findAll with `action` fixed to
  /// RATE_LIMIT_EXCEEDED — the row AuditedThrottlerGuard writes every time a
  /// limit is actually tripped.
  getRateLimitEvents(query: PaginationQueryDto): Promise<Paginated<AdminAuditLogEntryDto>> {
    return this.adminAuditLogReaderService.findAll({
      ...query,
      action: RATE_LIMIT_EXCEEDED_ACTION,
    });
  }

  /// Delegates to AdminUsersService.findAll with `status` fixed to
  /// SUSPENDED — any status the caller passes in is overridden, not merged.
  getSuspendedAccounts(query: PaginationQueryDto): Promise<Paginated<AdminAccountSummaryDto>> {
    return this.adminUsersService.findAll({
      ...query,
      status: AccountStatus.SUSPENDED,
    });
  }

  /// Thin pass-through to AdminUsersService.suspend — same signature, same
  /// audit behavior (ADMIN_SUSPENDED_ACCOUNT), re-exposed here purely so
  /// Trust & Safety is a discoverable entry point for "block this user".
  suspendAccount(accountId: string, admin: AdminCaller, dto: SuspendAccountDto): Promise<AdminAccountDetailDto> {
    return this.adminUsersService.suspend(accountId, admin, dto);
  }

  /// Thin pass-through to AdminUsersService.reactivate — same signature,
  /// same audit behavior (ADMIN_REACTIVATED_ACCOUNT).
  reactivateAccount(accountId: string, admin: AdminCaller): Promise<AdminAccountDetailDto> {
    return this.adminUsersService.reactivate(accountId, admin);
  }
}
