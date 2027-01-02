import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@edubell/database";
import type { FamilyRelation } from "@edubell/shared-types";
import { AuditLogService } from "../audit/audit-log.service";
import { OtpChallengeService } from "../auth/otp/otp-challenge.service";
import type { AccountContext } from "../common/decorators/current-account.decorator";
import { familyParents } from "../common/family-parents";
import { PrismaService } from "../database/prisma.service";
import { EMAIL_PROVIDER, type EmailProvider } from "../providers/email/email-provider.interface";
import { STORAGE_PROVIDER, type StorageProvider } from "../providers/storage/storage-provider.interface";
import type { FamilyDto, FamilyInvitationDto, MergeSummaryDto } from "./dto/family.dto";
import { isReadingDocuments, mergeFamilyData, pairSameChildren } from "./merge-family-data";

const INVITE_DAYS = 7;
const MAX_ADULTS = 6;
const MAX_INVITES_PER_DAY = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

/// Adults sharing one family's children, events and documents. The family is
/// the account of whoever started it (the owner); others point at it through
/// Account.familyId.
@Injectable()
export class FamilyService {
  private readonly logger = new Logger(FamilyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly otpChallenges: OtpChallengeService,
    private readonly auditLog: AuditLogService,
    @Inject(EMAIL_PROVIDER) private readonly emailProvider: EmailProvider,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  async getFamily(me: AccountContext): Promise<FamilyDto> {
    const adults = await familyParents(this.prisma, me.familyId);
    const invites = me.id === me.familyId ? await this.prisma.familyInvite.findMany({ where: { familyId: me.id, ...open() }, orderBy: { createdAt: "asc" } }) : [];
    return {
      adults: adults.map((a) => ({
        id: a.id,
        displayName: a.displayName,
        relation: (a.relation ?? null) as FamilyRelation | null,
        isYou: a.id === me.id,
        isOwner: a.id === me.familyId,
      })),
      invites: invites.map(({ id, email, expiresAt }) => ({ id, email, expiresAt })),
    };
  }

  async invite(me: AccountContext, typedEmail: string): Promise<FamilyDto> {
    this.assertOwner(me);
    const email = typedEmail.toLowerCase();
    const adults = await familyParents(this.prisma, me.id);
    if (adults.some((a) => a.email?.toLowerCase() === email)) {
      throw new BadRequestException(["They are already in your family."]);
    }
    const waiting = await this.prisma.familyInvite.findMany({ where: { familyId: me.id, ...open() } });
    if (adults.length + waiting.filter((i) => i.email !== email).length >= MAX_ADULTS) {
      throw new BadRequestException([`A family can have up to ${MAX_ADULTS} adults, including invites.`]);
    }
    const today = await this.prisma.familyInvite.count({ where: { familyId: me.id, createdAt: { gt: new Date(Date.now() - DAY_MS) } } });
    if (today >= MAX_INVITES_PER_DAY) {
      throw new BadRequestException(["You've sent a lot of invites today. Try again tomorrow."]);
    }

    const inviter = safeName(adults.find((a) => a.id === me.id)?.displayName ?? null);
    await this.emailProvider.sendMessage({
      to: email,
      subject: `${inviter} invited you to their family on EduBell`,
      text:
        `${inviter} invited you to share their children's school events on EduBell.\n\n` +
        `1. Install EduBell on your phone.\n2. Sign in with this email address: ${email}\n3. Open the invitation and tap Join family.\n\n` +
        `The invitation ends in ${INVITE_DAYS} days. If you don't know ${inviter}, you can ignore this email.`,
    });
    // Inviting the same person again replaces the earlier invite.
    await this.prisma.familyInvite.updateMany({ where: { familyId: me.id, email, ...open() }, data: { cancelledAt: new Date() } });
    await this.prisma.familyInvite.create({ data: { familyId: me.id, email, expiresAt: new Date(Date.now() + INVITE_DAYS * DAY_MS) } });
    return this.getFamily(me);
  }

  async cancelInvite(me: AccountContext, inviteId: string): Promise<void> {
    const { count } = await this.prisma.familyInvite.updateMany({ where: { id: inviteId, familyId: me.id, ...open() }, data: { cancelledAt: new Date() } });
    if (count === 0) throw new NotFoundException("Invite not found.");
  }

  async listInvitations(me: AccountContext): Promise<FamilyInvitationDto[]> {
    const invites = await this.prisma.familyInvite.findMany({ where: { email: me.email.toLowerCase(), ...open() }, orderBy: { createdAt: "desc" } });
    if (invites.length === 0) return [];
    const account = await this.prisma.account.findUnique({ where: { id: me.id } });
    const blockedReason = await this.blockedReason(this.prisma, me.id);
    const needsMerge = await this.hasData(this.prisma, me.id);
    const invitations: FamilyInvitationDto[] = [];
    for (const invite of invites) {
      const owner = await this.prisma.account.findUnique({ where: { id: invite.familyId } });
      if (!owner || owner.deletedAt) continue;
      invitations.push({ id: invite.id, invitedBy: owner.displayName, needsCode: !account?.emailVerifiedAt, needsMerge, blockedReason });
    }
    return invitations;
  }

  async sendInvitationCode(me: AccountContext, inviteId: string): Promise<void> {
    await this.findInvitation(this.prisma, me, inviteId);
    await this.otpChallenges.requestEmailChallenge(me.email);
  }

  async verifyInvitation(me: AccountContext, inviteId: string, code: string): Promise<void> {
    await this.findInvitation(this.prisma, me, inviteId);
    // Not a 401: the app answers those by renewing the session and trying again.
    await this.otpChallenges.verifyEmailChallenge(me.email, code).catch(() => {
      throw new BadRequestException(["That code is wrong or has expired."]);
    });
    await this.prisma.account.update({ where: { id: me.id }, data: { emailVerifiedAt: new Date() } });
  }

  async getMergeSummary(me: AccountContext, inviteId: string): Promise<MergeSummaryDto> {
    const invite = await this.findInvitation(this.prisma, me, inviteId);
    await this.assertEmailVerified(this.prisma, me.id);
    const blocked = await this.blockedReason(this.prisma, me.id);
    if (blocked) throw new ConflictException([blocked]);
    const owner = await this.findOwner(this.prisma, invite.familyId);
    const [yours, theirs] = await Promise.all([this.loadSide(me.id), this.loadSide(owner.id)]);
    return {
      invitedBy: owner.displayName,
      yours: yours.summary,
      theirs: theirs.summary,
      sameChildren: pairSameChildren(yours.children, theirs.children).map(({ from }) => ({ id: from.id, name: fullName(from), dateOfBirth: from.dateOfBirth as Date })),
      readingDocuments: await isReadingDocuments(this.prisma, [me.id, owner.id]),
    };
  }

  /// `mergeSameChildIds` is only given by an adult who has seen the merge
  /// summary; without it an account with data of its own is refused.
  async acceptInvitation(me: AccountContext, inviteId: string, mergeSameChildIds?: string[]): Promise<FamilyDto> {
    // Serializable, so two people accepting each other's invites at once, or
    // merging twice, can't both slip past the checks.
    const { familyId, name, merged } = await this.prisma
      .$transaction(
        async (tx) => {
          const invite = await this.findInvitation(tx, me, inviteId);
          const { displayName } = await this.assertEmailVerified(tx, me.id);
          const blocked = await this.blockedReason(tx, me.id);
          if (blocked) throw new ConflictException([blocked]);
          const owner = await this.findOwner(tx, invite.familyId);
          if ((await familyParents(tx, owner.id)).length >= MAX_ADULTS) throw new ConflictException(["This family is full."]);

          let merged: Awaited<ReturnType<typeof mergeFamilyData>> | undefined;
          if (await this.hasData(tx, me.id)) {
            if (!mergeSameChildIds) throw new ConflictException(["Check what will be merged first."]);
            if (await isReadingDocuments(tx, [me.id, owner.id])) throw new ConflictException(["A document is still being read. Try again in a few minutes."]);
            const children = (accountId: string) => tx.child.findMany({ where: { accountId, deletedAt: null }, orderBy: { createdAt: "asc" } });
            const same = pairSameChildren(await children(me.id), await children(owner.id)).filter(({ from }) => mergeSameChildIds.includes(from.id));
            if (same.length !== new Set(mergeSameChildIds).size) throw new ConflictException(["The children have changed since you looked. Check again before merging."]);
            merged = await mergeFamilyData(tx, me.id, owner.id, same);
            // With the merge or not at all: this is the only record of whose was what.
            await tx.auditLog.create({
              data: { actorType: "PARENT", actorId: me.id, action: "FAMILY_MERGED", entityType: "Account", entityId: owner.id, metadata: merged },
            });
          }

          await tx.familyInvite.update({ where: { id: invite.id }, data: { acceptedAt: new Date() } });
          await tx.familyInvite.updateMany({ where: { familyId: me.id, ...open() }, data: { cancelledAt: new Date() } });
          await tx.account.update({ where: { id: me.id }, data: { familyId: owner.id } });
          return { familyId: owner.id, name: displayName, merged };
        },
        { isolationLevel: "Serializable", timeout: 30_000 },
      )
      .catch((error: { code?: string }) => {
        if (error.code === "P2034") throw new ConflictException(["Something changed while you were joining. Try again."]);
        throw error;
      });

    await this.auditLog.record({ actorType: "PARENT", actorId: me.id, action: "FAMILY_JOINED", entityType: "Account", entityId: familyId });
    if (merged) await this.deleteFiles(merged.combinedUploads.map(({ from }) => from));
    await this.tellOwner(familyId, name, Boolean(merged));
    return this.getFamily({ ...me, familyId });
  }

  async removeAdult(me: AccountContext, accountId: string): Promise<void> {
    this.assertOwner(me);
    const { count } = await this.prisma.account.updateMany({ where: { id: accountId, familyId: me.id }, data: { familyId: null } });
    if (count === 0) throw new NotFoundException("They are not in your family.");
    await this.auditLog.record({ actorType: "PARENT", actorId: me.id, action: "FAMILY_ADULT_REMOVED", entityType: "Account", entityId: accountId });
  }

  async leave(me: AccountContext): Promise<void> {
    if (me.id === me.familyId) throw new BadRequestException(["You started this family, so you can't leave it."]);
    await this.prisma.account.update({ where: { id: me.id }, data: { familyId: null } });
    await this.auditLog.record({ actorType: "PARENT", actorId: me.id, action: "FAMILY_LEFT", entityType: "Account", entityId: me.familyId });
  }

  private assertOwner(me: AccountContext): void {
    if (me.id !== me.familyId) throw new ForbiddenException(["Only the person who started the family can do this."]);
  }

  /// The signed-in adult's own open invitation. Anyone else's id reads as not found.
  private async findInvitation(db: Db, me: AccountContext, inviteId: string) {
    const invite = await db.familyInvite.findFirst({ where: { id: inviteId, email: me.email.toLowerCase(), ...open() } });
    if (!invite) throw new NotFoundException("Invitation not found.");
    return invite;
  }

  private async blockedReason(db: Db, accountId: string): Promise<string | null> {
    const account = await db.account.findUnique({ where: { id: accountId } });
    if (account?.familyId) return "You are already in another family. Leave it first.";
    if ((await familyParents(db, accountId)).length > 1) return "Other adults share your family. Remove them first.";
    return null;
  }

  private async hasData(db: Db, accountId: string): Promise<boolean> {
    const where = { accountId, deletedAt: null };
    return Boolean((await db.child.findFirst({ where })) ?? (await db.familyItem.findFirst({ where })) ?? (await db.upload.findFirst({ where })));
  }

  private async assertEmailVerified(db: Db, accountId: string) {
    const account = await db.account.findUnique({ where: { id: accountId } });
    if (!account?.emailVerifiedAt) throw new ForbiddenException(["Enter the code sent to your email first."]);
    return account;
  }

  private async findOwner(db: Db, familyId: string) {
    const owner = await db.account.findUnique({ where: { id: familyId } });
    if (!owner || owner.deletedAt || owner.familyId) throw new NotFoundException("Invitation not found.");
    return owner;
  }

  private async loadSide(accountId: string) {
    const where = { accountId, deletedAt: null };
    const [children, events, documents] = await Promise.all([
      this.prisma.child.findMany({ where, orderBy: { createdAt: "asc" } }),
      this.prisma.familyItem.count({ where: { ...where, reviewStatus: { not: "REJECTED" } } }),
      this.prisma.upload.count({ where }),
    ]);
    return { children, summary: { children: children.map(fullName), events, documents } };
  }

  /// The second copies of documents both accounts had.
  private async deleteFiles(uploadIds: string[]): Promise<void> {
    for (const upload of await this.prisma.upload.findMany({ where: { id: { in: uploadIds } } })) {
      for (const key of [upload.storageKeyQuarantine, upload.storageKeyProcessing]) {
        if (key) await this.storage.delete(key).catch((error) => this.logger.error(`Couldn't delete ${key} after a merge`, error));
      }
      await this.prisma.upload.update({ where: { id: upload.id }, data: { rawText: null, storageKeyQuarantine: null, storageKeyProcessing: null } });
    }
  }

  private async tellOwner(ownerId: string, joinedName: string | null, merged: boolean): Promise<void> {
    const owner = await this.prisma.account.findUnique({ where: { id: ownerId } });
    if (!owner?.email) return;
    const name = safeName(joinedName);
    await this.emailProvider
      .sendMessage({
        to: owner.email,
        subject: `${name} joined your family on EduBell`,
        text: `${name} can now see and edit your children, events and documents.${merged ? " The children, events and documents they already had are now in your family too." : ""}\n\nIf you didn't expect this, open Profile in EduBell and remove them.`,
      })
      .catch((error) => this.logger.error("Couldn't email the owner about a new adult", error));
  }
}

function fullName(child: { firstName: string; lastName: string | null }): string {
  return `${child.firstName} ${child.lastName ?? ""}`.trim();
}

type Db = Pick<Prisma.TransactionClient, "account" | "child" | "familyInvite" | "familyItem" | "upload">;

function open() {
  return { acceptedAt: null, cancelledAt: null, expiresAt: { gt: new Date() } };
}

/// A name goes into emails to people who never asked for them, so anything that
/// could read as a link or a message is taken out.
function safeName(name: string | null): string {
  return (name ?? "").replace(/[^\p{L}\p{M}' -]/gu, "").trim().slice(0, 40) || "An EduBell parent";
}
