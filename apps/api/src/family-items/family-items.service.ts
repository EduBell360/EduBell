import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { FamilyItemReviewStatus, ReviewQuestionStatus, ReviewQuestionType } from "@edubell/shared-types";
import { PrismaService } from "../database/prisma.service";
import { EXTRACTION_PROMPT_VERSION } from "../providers/ai/prompts/extraction-prompt";
import { CanonicalReuseService } from "../uploads/canonical-reuse.service";
import type { UpdateFamilyItemDto } from "./dto/update-family-item.dto";
import type { CreateFamilyItemDto } from "./dto/create-family-item.dto";
import type { FamilyItemResponseDto } from "./dto/family-item-response.dto";

interface FamilyItemRow {
  id: string;
  accountId: string;
  uploadId: string | null;
  canonicalItemId: string | null;
  childId: string | null;
  itemType: string;
  category: string | null;
  title: string;
  titleEn: string | null;
  schoolSectionLabel: string | null;
  grades: string[];
  sections: string[];
  dateStart: Date | null;
  dateEnd: Date | null;
  time: string | null;
  location: string | null;
  requirements: string[];
  parentAction: string | null;
  details: string | null;
  sourceQuote: string;
  confidence: unknown;
  possiblyCutOff: boolean;
  reviewStatus: string;
  rejectionReason: string | null;
  possibleDuplicateOfId: string | null;
  mergedIntoId: string | null;
  createdAt: Date;
  deletedAt: Date | null;
}

const DIFFABLE_FIELDS = ["title", "titleEn", "category", "dateStart", "dateEnd", "time", "location", "parentAction", "details", "childId"] as const;

/// Brief §5 stage 7 review screen: confirm / edit / reject / merge — the
/// family_items analogue of EventsService, following the same shape
/// (findOwned/diff-and-log/soft-ish status transitions) but against the new
/// model. "Split" (ungrouping a wrongly-grouped upload, brief §7) lives on
/// UploadsService instead — it's a property of the Upload, not an item.
@Injectable()
export class FamilyItemsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly canonicalReuse: CanonicalReuseService,
  ) {}

  async findAllForAccount(accountId: string, uploadId?: string): Promise<FamilyItemResponseDto[]> {
    const items = await this.prisma.familyItem.findMany({
      where: { accountId, deletedAt: null, ...(uploadId ? { uploadId } : {}) },
    });
    const withQuestions = await this.attachOpenQuestionFlags(items);
    return withQuestions.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async findOneForAccount(accountId: string, id: string): Promise<FamilyItemResponseDto> {
    const item = await this.findOwned(accountId, id);
    return (await this.attachOpenQuestionFlags([item]))[0];
  }

  /// Manual entry (EduBell-Mobile's typed-in "Add Event" form, no Upload
  /// behind it) — created already CONFIRMED, same as the old manual-entry
  /// flow it replaces: a parent typing their own event in doesn't need a
  /// review step. sourceQuote/confidence have no real document to point at,
  /// so they're set to fixed "parent-authored" values rather than left null
  /// (both are non-nullable columns, same as every extraction-origin row).
  async create(accountId: string, dto: CreateFamilyItemDto): Promise<FamilyItemResponseDto> {
    if (dto.childId) {
      await this.assertChildOwnedByAccount(accountId, dto.childId);
    }

    const item = await this.prisma.familyItem.create({
      data: {
        accountId,
        uploadId: null,
        childId: dto.childId ?? null,
        itemType: dto.itemType,
        category: dto.category ?? null,
        title: dto.title,
        grades: [],
        sections: [],
        dateStart: dto.dateStart ? new Date(dto.dateStart) : null,
        dateEnd: dto.dateEnd ? new Date(dto.dateEnd) : null,
        time: dto.time ?? null,
        location: dto.location ?? null,
        requirements: dto.requirements ?? [],
        parentAction: dto.parentAction ?? null,
        details: dto.details ?? null,
        sourceQuote: "Entered manually by parent.",
        confidence: 1,
        reviewStatus: FamilyItemReviewStatus.CONFIRMED,
      },
    });

    return this.findOneForAccount(accountId, item.id);
  }

  /// Hard delete, from the parent's point of view (EduBell-Mobile's
  /// existing "this can't be undone" confirm-alert, unchanged — no reason
  /// prompt). Implemented as a timestamped soft-delete under the hood, same
  /// convention as Child/Event/Document/Account elsewhere in this codebase,
  /// so review history/audit trail survives — but excluded from every
  /// find/list query (findOwned, findAllForAccount) exactly like a real
  /// delete from the API's point of view.
  async remove(accountId: string, id: string): Promise<void> {
    await this.findOwned(accountId, id);
    await this.prisma.familyItem.update({ where: { id }, data: { deletedAt: new Date() } });
  }

  /// Brief D26: an item with an unanswered review question stays in review
  /// — confirming it is blocked until the question is answered.
  async confirm(accountId: string, id: string): Promise<FamilyItemResponseDto> {
    const existing = await this.findOwned(accountId, id);
    if (existing.reviewStatus === FamilyItemReviewStatus.PENDING_REVIEW) {
      const openQuestion = await this.prisma.reviewQuestion.findFirst({ where: { familyItemId: id, status: ReviewQuestionStatus.OPEN } });
      if (openQuestion) {
        throw new BadRequestException("This item has an unanswered question — answer it before confirming.");
      }
      await this.prisma.familyItem.update({ where: { id }, data: { reviewStatus: FamilyItemReviewStatus.CONFIRMED } });
    }
    return this.findOneForAccount(accountId, id);
  }

  async update(accountId: string, id: string, dto: UpdateFamilyItemDto): Promise<FamilyItemResponseDto> {
    const existing = await this.findOwned(accountId, id);

    if (dto.childId !== undefined && dto.childId !== existing.childId && dto.childId !== null) {
      await this.assertChildOwnedByAccount(accountId, dto.childId);
    }

    const data: Record<string, unknown> = {};
    for (const field of ["title", "titleEn", "category", "time", "location", "parentAction", "details"] as const) {
      if (dto[field] !== undefined) data[field] = dto[field];
    }
    if (dto.dateStart !== undefined) data.dateStart = dto.dateStart ? new Date(dto.dateStart) : null;
    if (dto.dateEnd !== undefined) data.dateEnd = dto.dateEnd ? new Date(dto.dateEnd) : null;
    if (dto.requirements !== undefined) data.requirements = dto.requirements;
    if (dto.childId !== undefined) data.childId = dto.childId;

    const updated = await this.prisma.familyItem.update({ where: { id }, data });

    // Brief §12 review_feedback: every parent edit as a before/after diff.
    for (const field of DIFFABLE_FIELDS) {
      const before = this.serialize((existing as unknown as Record<string, unknown>)[field]);
      const after = this.serialize((updated as unknown as Record<string, unknown>)[field]);
      if (before !== after) {
        await this.prisma.reviewFeedback.create({
          data: { familyItemId: id, fieldName: field, oldValue: before, newValue: after, promptVersion: EXTRACTION_PROMPT_VERSION },
        });
        // Brief §9: "repeated identical corrections flag the canonical
        // record for internal review" — only applicable to items copied
        // from a shared canonical item in the first place.
        if (existing.canonicalItemId) {
          await this.canonicalReuse.recordCorrectionAndMaybeFlag(existing.canonicalItemId, field, after);
        }
      }
    }

    return this.findOneForAccount(accountId, id);
  }

  /// Sets one child on several items at once. That also settles each item's
  /// open CHILD or SECTION_LABEL question, since both only exist to find the
  /// child; a DATE question stays open.
  async assignChild(accountId: string, itemIds: string[], childId: string): Promise<FamilyItemResponseDto[]> {
    await this.assertChildOwnedByAccount(accountId, childId);
    // Reject the whole request before changing anything if one id is wrong.
    for (const id of itemIds) await this.findOwned(accountId, id);

    for (const id of itemIds) await this.update(accountId, id, { childId });
    await this.prisma.reviewQuestion.updateMany({
      where: {
        familyItemId: { in: itemIds },
        questionType: { in: [ReviewQuestionType.CHILD, ReviewQuestionType.SECTION_LABEL] },
        status: ReviewQuestionStatus.OPEN,
      },
      data: { status: ReviewQuestionStatus.ANSWERED, answer: { childId }, answeredAt: new Date() },
    });
    return Promise.all(itemIds.map((id) => this.findOneForAccount(accountId, id)));
  }

  /// Approves or rejects several items at once. An item with an open question
  /// can't be approved and is left as it is, like confirm(). Approving also
  /// brings back an item rejected by mistake; an approved one is never rejected.
  async review(accountId: string, itemIds: string[], decision: "approve" | "reject"): Promise<FamilyItemResponseDto[]> {
    const items: FamilyItemRow[] = [];
    for (const id of itemIds) items.push(await this.findOwned(accountId, id));

    if (decision === "approve") {
      const ready = (await this.attachOpenQuestionFlags(items)).filter((i) => !i.hasOpenQuestions).map((i) => i.id);
      await this.prisma.familyItem.updateMany({
        where: {
          id: { in: ready },
          reviewStatus: { in: [FamilyItemReviewStatus.PENDING_REVIEW, FamilyItemReviewStatus.REJECTED] },
          mergedIntoId: null,
        },
        data: { reviewStatus: FamilyItemReviewStatus.CONFIRMED, rejectionReason: null },
      });
    } else {
      await this.prisma.familyItem.updateMany({
        where: { id: { in: itemIds }, reviewStatus: FamilyItemReviewStatus.PENDING_REVIEW },
        data: { reviewStatus: FamilyItemReviewStatus.REJECTED, rejectionReason: "Not relevant" },
      });
    }
    return Promise.all(itemIds.map((id) => this.findOneForAccount(accountId, id)));
  }

  async reject(accountId: string, id: string, reason: string): Promise<FamilyItemResponseDto> {
    await this.findOwned(accountId, id);
    await this.prisma.familyItem.update({
      where: { id },
      data: { reviewStatus: FamilyItemReviewStatus.REJECTED, rejectionReason: reason },
    });
    return this.findOneForAccount(accountId, id);
  }

  /// Brief §8/§23: "possible duplicate — merge?" — always an explicit
  /// parent action (never a silent automatic merge); the target item stays
  /// as the single surviving record.
  async merge(accountId: string, id: string, mergeIntoId: string): Promise<FamilyItemResponseDto> {
    await this.findOwned(accountId, id);
    await this.findOwned(accountId, mergeIntoId);
    await this.prisma.familyItem.update({
      where: { id },
      data: { mergedIntoId: mergeIntoId, reviewStatus: FamilyItemReviewStatus.REJECTED, rejectionReason: "Merged into another item." },
    });
    return this.findOneForAccount(accountId, id);
  }

  /// Brief §9: "any family can report a reused item, which stops further
  /// reuse until reviewed" — only meaningful for an item actually copied
  /// from a shared canonical item.
  async reportReuse(accountId: string, id: string): Promise<FamilyItemResponseDto> {
    const item = await this.findOwned(accountId, id);
    if (!item.canonicalItemId) {
      throw new BadRequestException("This item wasn't shared from another family — there's nothing to report.");
    }
    const canonicalItem = await this.prisma.canonicalItem.findUnique({ where: { id: item.canonicalItemId } });
    if (canonicalItem) {
      await this.canonicalReuse.flagForReview(canonicalItem.canonicalDocumentId, "a family reported this shared item");
    }
    return this.findOneForAccount(accountId, id);
  }

  private serialize(value: unknown): string | null {
    if (value === null || value === undefined) return null;
    if (value instanceof Date) return value.toISOString();
    return String(value);
  }

  private async assertChildOwnedByAccount(accountId: string, childId: string): Promise<void> {
    const child = await this.prisma.child.findUnique({ where: { id: childId } });
    if (!child || child.accountId !== accountId || child.deletedAt) {
      throw new NotFoundException("childId does not reference a child you own.");
    }
  }

  private async findOwned(accountId: string, id: string): Promise<FamilyItemRow> {
    const item = await this.prisma.familyItem.findUnique({ where: { id } });
    if (!item || item.accountId !== accountId || item.deletedAt) {
      throw new NotFoundException("Family item not found.");
    }
    return item;
  }

  private async attachOpenQuestionFlags(items: FamilyItemRow[]): Promise<FamilyItemResponseDto[]> {
    const ids = items.map((i) => i.id);
    const openQuestions = ids.length
      ? await this.prisma.reviewQuestion.findMany({ where: { familyItemId: { in: ids }, status: ReviewQuestionStatus.OPEN } })
      : [];
    const openIds = new Set(openQuestions.map((q) => q.familyItemId));
    return items.map((item) => this.toResponseDto(item, openIds.has(item.id)));
  }

  private toResponseDto(item: FamilyItemRow, hasOpenQuestions: boolean): FamilyItemResponseDto {
    return {
      id: item.id,
      uploadId: item.uploadId,
      childId: item.childId,
      itemType: item.itemType,
      category: item.category,
      title: item.title,
      titleEn: item.titleEn,
      schoolSectionLabel: item.schoolSectionLabel,
      grades: item.grades,
      sections: item.sections,
      dateStart: item.dateStart,
      dateEnd: item.dateEnd,
      time: item.time,
      location: item.location,
      requirements: item.requirements,
      parentAction: item.parentAction,
      details: item.details,
      sourceQuote: item.sourceQuote,
      confidence: Number(item.confidence),
      possiblyCutOff: item.possiblyCutOff,
      reviewStatus: item.reviewStatus as FamilyItemResponseDto["reviewStatus"],
      rejectionReason: item.rejectionReason,
      possibleDuplicateOfId: item.possibleDuplicateOfId,
      mergedIntoId: item.mergedIntoId,
      hasOpenQuestions,
      isSharedFromCanonical: item.canonicalItemId !== null,
      createdAt: item.createdAt,
    };
  }
}
