import { Injectable, NotFoundException } from "@nestjs/common";
import { AccountStatus, ChildStatus } from "@edubell/shared-types";
import type { Account as PrismaAccount } from "@edubell/database";
import { PrismaService } from "../../database/prisma.service";
import { AuditLogService } from "../../audit/audit-log.service";
import type { Paginated } from "../dto/pagination.dto";
import type { AdminAccountDetailDto, AdminAccountPiiDto, AdminAccountSearchQueryDto, AdminAccountSummaryDto, SuspendAccountDto } from "./dto/admin-account.dto";
import type { AdminChildSummaryDto } from "./dto/admin-child.dto";
import { maskEmail, maskPhone } from "../common/pii-mask.util";

/// The caller's cosmetic identity, resolved from AdminGuard/AdminRoleDirectoryService
/// upstream — deliberately structural (not the full AccountContext type) so
/// this service doesn't need to know how the controller resolved it.
export interface AdminCaller {
  id?: string;
  email: string;
  role: string;
}

/// Users & Children (Phase 1, Module 2 of the admin build plan). Every list/
/// detail method returns masked phone/email by default (spec §47/§52) — the
/// only path to raw PII is revealPii, which is always audited before it
/// returns anything. suspend/reactivate are the only writes in this module,
/// both audited with before/after status in metadata.
@Injectable()
export class AdminUsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  async findAll(query: AdminAccountSearchQueryDto): Promise<Paginated<AdminAccountSummaryDto>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const where: Record<string, unknown> = { deletedAt: null };
    if (query.status) where.status = query.status;
    if (query.createdFrom || query.createdTo) {
      where.createdAt = {
        ...(query.createdFrom ? { gt: new Date(query.createdFrom) } : {}),
        ...(query.createdTo ? { lt: new Date(query.createdTo) } : {}),
      };
    }

    if (query.search) {
      const matchingIds = await this.searchAccountIdsByDisplayName(query.search);
      if (matchingIds.length === 0) {
        // Nothing matched the name search — skip the main query entirely
        // rather than issuing an `id IN ()` that some drivers reject.
        return { items: [], total: 0, page, pageSize };
      }
      where.id = { in: matchingIds };
    }

    const [total, accounts] = await Promise.all([
      this.prisma.account.count({ where }),
      this.prisma.account.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    const childCounts = await this.childCountsByAccountId(accounts.map((account) => account.id));

    return {
      items: accounts.map((account) => this.toSummaryDto(account, childCounts.get(account.id) ?? 0)),
      total,
      page,
      pageSize,
    };
  }

  async findOne(accountId: string): Promise<AdminAccountDetailDto> {
    const account = await this.getAccountOrThrow(accountId);
    const childCount = await this.prisma.child.count({ where: { accountId, deletedAt: null } });
    return this.toDetailDto(account, childCount);
  }

  async findChildren(accountId: string): Promise<AdminChildSummaryDto[]> {
    await this.getAccountOrThrow(accountId);

    const children = await this.prisma.child.findMany({
      where: { accountId, deletedAt: null },
      orderBy: { createdAt: "desc" },
    });

    // DOB intentionally omitted (see AdminChildSummaryDto's doc comment).
    return children.map((child) => ({
      id: child.id,
      firstName: child.firstName,
      lastName: child.lastName,
      grade: child.grade,
      status: child.status as ChildStatus,
    }));
  }

  /// Always audits ADMIN_VIEWED_PII before returning — this is the one path
  /// in the admin console that ever surfaces a raw phone/email/displayName.
  async revealPii(accountId: string, admin: AdminCaller): Promise<AdminAccountPiiDto> {
    const account = await this.getAccountOrThrow(accountId);

    await this.auditLog.record({
      actorType: "ADMIN",
      actorId: admin.id ?? admin.email,
      action: "ADMIN_VIEWED_PII",
      entityType: "Account",
      entityId: accountId,
      metadata: { role: admin.role },
    });

    return {
      phoneNumber: account.phoneNumber,
      email: account.email,
      displayName: account.displayName,
    };
  }

  async suspend(accountId: string, admin: AdminCaller, dto: SuspendAccountDto): Promise<AdminAccountDetailDto> {
    const account = await this.getAccountOrThrow(accountId);
    const previousStatus = account.status;

    const updated = await this.prisma.account.update({
      where: { id: accountId },
      data: {
        status: AccountStatus.SUSPENDED,
        statusReason: dto.reason,
        statusUpdatedAt: new Date(),
        statusUpdatedBy: admin.email,
      },
    });

    await this.auditLog.record({
      actorType: "ADMIN",
      actorId: admin.id ?? admin.email,
      action: "ADMIN_SUSPENDED_ACCOUNT",
      entityType: "Account",
      entityId: accountId,
      metadata: { role: admin.role, reason: dto.reason, previousStatus, newStatus: AccountStatus.SUSPENDED },
    });

    const childCount = await this.prisma.child.count({ where: { accountId, deletedAt: null } });
    return this.toDetailDto(updated, childCount);
  }

  async reactivate(accountId: string, admin: AdminCaller): Promise<AdminAccountDetailDto> {
    const account = await this.getAccountOrThrow(accountId);
    const previousStatus = account.status;

    const updated = await this.prisma.account.update({
      where: { id: accountId },
      data: {
        status: AccountStatus.ACTIVE,
        // Nothing to justify anymore — clear the denormalized suspension
        // reason cache; the prior reason stays on record in AuditLog.
        statusReason: null,
        statusUpdatedAt: new Date(),
        statusUpdatedBy: admin.email,
      },
    });

    await this.auditLog.record({
      actorType: "ADMIN",
      actorId: admin.id ?? admin.email,
      action: "ADMIN_REACTIVATED_ACCOUNT",
      entityType: "Account",
      entityId: accountId,
      metadata: { role: admin.role, reason: null, previousStatus, newStatus: AccountStatus.ACTIVE },
    });

    const childCount = await this.prisma.child.count({ where: { accountId, deletedAt: null } });
    return this.toDetailDto(updated, childCount);
  }

  /// Matches the codebase-wide convention (see JwtAuthGuard/AdminGuard/
  /// events docs): never distinguish "doesn't exist" from "exists but
  /// soft-deleted" — both 404 identically.
  private async getAccountOrThrow(accountId: string): Promise<PrismaAccount> {
    const account = await this.prisma.account.findFirst({ where: { id: accountId, deletedAt: null } });
    if (!account) throw new NotFoundException("Account not found.");
    return account;
  }

  private async childCountsByAccountId(accountIds: string[]): Promise<Map<string, number>> {
    if (accountIds.length === 0) return new Map();

    const groups = await this.prisma.child.groupBy({
      by: ["accountId"],
      where: { accountId: { in: accountIds }, deletedAt: null },
      _count: true,
    });

    return new Map(groups.map((group) => [group.accountId, group._count as number]));
  }

  /// Kept as its own thin, separately-testable method rather than inlined
  /// into findAll's where-clause, for two reasons: (1) a raw parameterized
  /// query can't be exercised against FakePrismaService (no $queryRaw
  /// support), so isolating it keeps the rest of findAll's filter logic
  /// testable with the normal Prisma-shape fakes; (2) it's a deliberate
  /// choice over Prisma's `contains`/`mode: "insensitive"` — the Phase 0
  /// trigram index is built on the *expression* `lower(display_name)`, and
  /// only a query matching that same expression is reliably plannable
  /// against it. Prisma's insensitive-contains mode compiles to a plain
  /// `ILIKE` against the raw column, which Postgres won't reliably match to
  /// an index defined on `lower(...)` — at "millions of users" scale (this
  /// index's whole reason for existing) that distinction matters.
  private async searchAccountIdsByDisplayName(search: string): Promise<string[]> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM accounts
      WHERE deleted_at IS NULL AND lower(display_name) LIKE lower(${`%${search}%`})
    `;
    return rows.map((row) => row.id);
  }

  private toSummaryDto(account: PrismaAccount, childCount: number): AdminAccountSummaryDto {
    return {
      id: account.id,
      maskedPhone: maskPhone(account.phoneNumber),
      maskedEmail: maskEmail(account.email),
      displayName: account.displayName,
      status: account.status as AccountStatus,
      childCount,
      createdAt: account.createdAt,
    };
  }

  private toDetailDto(account: PrismaAccount, childCount: number): AdminAccountDetailDto {
    return {
      ...this.toSummaryDto(account, childCount),
      statusReason: account.statusReason ?? null,
      statusUpdatedAt: account.statusUpdatedAt ?? null,
    };
  }
}
