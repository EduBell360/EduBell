import { Injectable, NotFoundException } from "@nestjs/common";
import { AccountStatus } from "@edubell/shared-types";
import { PrismaService } from "../database/prisma.service";
import { ChildrenService } from "../children/children.service";
import { UploadsService } from "../uploads/uploads.service";
import { AuditLogService } from "../audit/audit-log.service";
import type { UpdateParentDto } from "./dto/update-parent.dto";
import type { ParentProfileDto } from "./dto/parent-profile.dto";

/// Every method here is scoped to `accountId` resolved server-side by
/// JwtAuthGuard from the verified token's `sub` claim (Business Rule 14,
/// spec §48) — there is deliberately no "get parent by id" method a
/// controller could accidentally wire up to a client-supplied id. A parent
/// can only ever read/write their own profile.
@Injectable()
export class ParentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly childrenService: ChildrenService,
    private readonly uploadsService: UploadsService,
    private readonly auditLog: AuditLogService,
  ) {}

  async getSelf(accountId: string): Promise<ParentProfileDto> {
    const account = await this.prisma.account.findUnique({ where: { id: accountId } });
    // JwtAuthGuard already confirmed this account exists and isn't
    // deleted/suspended-out on every request, so this is a defensive check
    // (e.g. a race with account deletion mid-request), not the expected path.
    if (!account || account.deletedAt) {
      throw new NotFoundException("Parent profile not found.");
    }
    return this.toProfileDto(account);
  }

  async updateSelf(accountId: string, dto: UpdateParentDto): Promise<ParentProfileDto> {
    const account = await this.prisma.account.findUnique({ where: { id: accountId } });
    if (!account || account.deletedAt) {
      throw new NotFoundException("Parent profile not found.");
    }

    // Only build keys the DTO actually supplied — a PATCH that omits
    // displayName/email must leave them untouched, not overwrite with
    // undefined. Only fields present on UpdateParentDto can ever be written
    // here — phoneNumber/status/auth0UserId are not settable via this
    // endpoint, by construction of the DTO (spec §51, Business Rule 14).
    const data: { displayName?: string; email?: string } = {};
    if (dto.displayName !== undefined) {
      data.displayName = dto.displayName;
    }
    if (dto.email !== undefined) {
      data.email = dto.email;
    }

    const updated = await this.prisma.account.update({
      where: { id: accountId },
      data,
    });
    return this.toProfileDto(updated);
  }

  /// Account/data deletion architecture (spec §47). Soft-delete only — same
  /// rationale as everywhere else in this schema (Child->FamilyItem is a
  /// required, cascading FK; hard-deleting an account would silently
  /// destroy every child's item history). Cascades to the account's own
  /// children and uploads (each already has its own soft-delete method);
  /// family_items are deliberately left untouched, exactly as removing a
  /// single child already leaves that child's items untouched. The nightly
  /// retention job (brief §5 stage 8) separately hard-deletes blob bytes for
  /// a deleted account's uploads.
  ///
  /// This is also, today, the account's entire session-revocation
  /// mechanism: JwtAuthGuard rejects any token whose account has
  /// `deletedAt` set or `status: DELETED` on the very next request, so no
  /// separate token blacklist is needed for an MVP with stateless JWTs.
  async deleteSelf(accountId: string): Promise<void> {
    const account = await this.prisma.account.findUnique({ where: { id: accountId } });
    if (!account || account.deletedAt) {
      throw new NotFoundException("Parent profile not found.");
    }

    const childrenArchived = await this.childrenService.removeAllForAccount(accountId);
    const uploadsArchived = await this.uploadsService.removeAllForAccount(accountId);

    await this.prisma.account.update({
      where: { id: accountId },
      data: { status: AccountStatus.DELETED, deletedAt: new Date() },
    });

    await this.auditLog.record({
      actorType: "PARENT",
      actorId: accountId,
      action: "ACCOUNT_DELETED",
      entityType: "Account",
      entityId: accountId,
      metadata: { childrenArchived, uploadsArchived },
    });
  }

  private toProfileDto(account: {
    id: string;
    phoneNumber: string;
    displayName: string | null;
    email: string | null;
    status: string;
    createdAt: Date;
  }): ParentProfileDto {
    return {
      id: account.id,
      phoneNumber: account.phoneNumber,
      displayName: account.displayName,
      email: account.email,
      status: account.status,
      createdAt: account.createdAt,
    };
  }
}
