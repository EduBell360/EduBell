import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { AccountStatus, type FamilyRelation } from "@edubell/shared-types";
import { familyParents } from "../common/family-parents";
import { moveFamilyData } from "../common/move-family-data";
import { PrismaService } from "../database/prisma.service";
import { ChildrenService } from "../children/children.service";
import { UploadsService } from "../uploads/uploads.service";
import { OtpChallengeService } from "../auth/otp/otp-challenge.service";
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
    private readonly otpChallenges: OtpChallengeService,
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
    // displayName must leave it untouched, not overwrite with undefined. Only fields present on UpdateParentDto can ever be written
    // here — phoneNumber/status/auth0UserId are not settable via this
    // endpoint, by construction of the DTO (spec §51, Business Rule 14).
    const data: { displayName?: string; relation?: FamilyRelation } = {};
    if (dto.displayName !== undefined) {
      data.displayName = dto.displayName;
    }
    if (dto.relation !== undefined) {
      data.relation = dto.relation;
    }
    // The email signs the parent in, so a new one has to be proved first. App
    // versions up to build 18 send the current email along with the name.
    if (dto.email !== undefined && dto.email !== account.email) {
      throw new BadRequestException(["To change your email, update EduBell to the latest version."]);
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

    const [heir] = (await familyParents(this.prisma, accountId)).filter((a) => a.id !== accountId);
    if (heir) return this.deleteSelfAndHandOver(accountId, heir.id);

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

  /// Other adults still share this family, so only the login goes: the first
  /// of them takes over the children, events and documents.
  private async deleteSelfAndHandOver(accountId: string, heirId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await moveFamilyData(tx, accountId, heirId);
      await tx.account.update({ where: { id: heirId }, data: { familyId: null } });
      await tx.account.updateMany({ where: { familyId: accountId }, data: { familyId: heirId } });
      await tx.familyInvite.updateMany({ where: { familyId: accountId, acceptedAt: null, cancelledAt: null }, data: { cancelledAt: new Date() } });
      await tx.account.update({ where: { id: accountId }, data: { status: AccountStatus.DELETED, deletedAt: new Date() } });
    });
    await this.auditLog.record({
      actorType: "PARENT",
      actorId: accountId,
      action: "ACCOUNT_DELETED",
      entityType: "Account",
      entityId: accountId,
      metadata: { familyHandedTo: heirId },
    });
  }

  async requestEmailChange(email: string): Promise<void> {
    await this.otpChallenges.requestEmailChallenge(email);
  }

  /// Says an email is taken only to someone who has proved they can read it.
  async confirmEmailChange(accountId: string, email: string, code: string): Promise<ParentProfileDto> {
    // Not a 401: the app answers those by renewing the session and trying again.
    await this.otpChallenges.verifyEmailChallenge(email, code).catch(() => {
      throw new BadRequestException(["That code is wrong or has expired."]);
    });
    const holder = await this.prisma.account.findUnique({ where: { email } });
    if (holder && holder.id !== accountId) {
      throw new BadRequestException(["Another EduBell account already uses this email."]);
    }
    const updated = await this.prisma.account.update({ where: { id: accountId }, data: { email, emailVerifiedAt: new Date() } });
    await this.auditLog.record({ actorType: "PARENT", actorId: accountId, action: "EMAIL_CHANGED", entityType: "Account", entityId: accountId });
    return this.toProfileDto(updated);
  }

  private toProfileDto(account: {
    id: string;
    phoneNumber: string;
    displayName: string | null;
    relation?: string | null;
    email: string | null;
    status: string;
    createdAt: Date;
  }): ParentProfileDto {
    return {
      id: account.id,
      phoneNumber: account.phoneNumber,
      displayName: account.displayName,
      relation: (account.relation ?? null) as FamilyRelation | null,
      email: account.email,
      status: account.status,
      createdAt: account.createdAt,
    };
  }
}
