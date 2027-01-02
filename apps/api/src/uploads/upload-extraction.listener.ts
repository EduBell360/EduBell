import { Inject, Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { FamilyItemReviewStatus, ReviewQuestionStatus, ReviewQuestionType, UploadStatus } from "@edubell/shared-types";
import { PrismaService } from "../database/prisma.service";
import { AppConfigService } from "../config/app-config.service";
import { STORAGE_PROVIDER, type StorageProvider } from "../providers/storage/storage-provider.interface";
import { QUEUE_NAMES, QUEUE_PROVIDER, type QueueProvider } from "../providers/queue/queue-provider.interface";
import {
  DOCUMENT_AI_PROVIDER,
  type DocumentAIProvider,
  type DocumentExtractionRequest,
  type DocumentExtractionResponse,
} from "../providers/ai/document-ai-provider.interface";
import type { ExtractionItem } from "../providers/ai/document-extraction-schema";
import { EXTRACTION_PROMPT_VERSION } from "../providers/ai/prompts/extraction-prompt";
import { NotificationsService } from "../notifications/notifications.service";
import { extractWithEscalation } from "./extraction-orchestrator";
import { extractPdfTextLayer } from "./pdf-text-extractor";
import { familyParents } from "../common/family-parents";
import { maskPii } from "./pii-masker";
import { matchChildForItemWithHint, type FamilyChildLite, type SchoolSectionDefault } from "./item-child-matcher";
import { deriveAccountSchoolId } from "./account-school";
import { CanonicalReuseService } from "./canonical-reuse.service";
import { titleSimilarity } from "./title-similarity";
import { ConsentService, DOCUMENT_AI_PROCESSING_CONSENT_TYPE } from "../consent/consent.service";

interface UploadProcessRequestedPayload {
  uploadId: string;
  accountId: string;
}

interface CanonicalItemLike {
  id: string;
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
  requirements: string[];
  parentAction: string | null;
  details: string | null;
  sourceQuote: string;
  confidence: unknown;
}

/// Brief §5 stages 3-7, entirely in-process (D12: stay in Node) — no
/// worker-bound HTTP-polling leg exists for this queue (see QUEUE_NAMES'
/// doc comment); this listener IS the worker for the new pipeline.
///
/// Order: consent gate -> (stage 3) cross-family reuse match (L1/L2,
/// school-scoped) -> if matched, copy canonical items and stop; otherwise
/// L5 result cache check -> (stage 4) pick text vs image path, masking the
/// text path -> (stage 5/6) Haiku extraction with escalation and §11 schema
/// validation (both already inside ClaudeDocumentAiProvider) -> D20 old-notice
/// check -> (stage 7) write family_items + review questions + event-level
/// duplicate flags + canonical write-path, notify.
@Injectable()
export class UploadExtractionListener implements OnModuleInit {
  private readonly logger = new Logger(UploadExtractionListener.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    @Inject(DOCUMENT_AI_PROVIDER) private readonly aiProvider: DocumentAIProvider,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    @Inject(QUEUE_PROVIDER) private readonly queue: QueueProvider,
    private readonly notifications: NotificationsService,
    private readonly canonicalReuse: CanonicalReuseService,
    private readonly consent: ConsentService,
  ) {}

  onModuleInit(): void {
    this.queue.subscribe<UploadProcessRequestedPayload>(QUEUE_NAMES.UPLOAD_PROCESS_REQUESTED, async (message) => {
      await this.handle(message.body);
    });
  }

  private async handle(payload: UploadProcessRequestedPayload): Promise<void> {
    const uploadId = payload.uploadId;
    const upload = await this.prisma.upload.findUnique({ where: { id: uploadId } });
    if (!upload) {
      this.logger.warn(`[upload ${uploadId}] Received process request for unknown upload — ignoring.`);
      return;
    }
    // Idempotency (brief §14's "every job idempotent via L5" + this repo's
    // own convention elsewhere) — a redelivered message for an upload
    // already past PROCESSING is a no-op.
    if (upload.status !== UploadStatus.PROCESSING) {
      this.logger.warn(`[upload ${uploadId}] Already past the process stage (status=${upload.status}) — ignoring duplicate.`);
      return;
    }

    // Brief §14 consent hook: AI processing of an upload's content is the
    // one place this pipeline sends family data to a third party — gated on
    // an active, granted consent record rather than assumed. Checked here
    // (not earlier at requestUpload/confirmUpload) so a parent who withdraws
    // consent between confirming an upload and it reaching this queue still
    // has it honored. Either parent withdrawing stops it for the family.
    const parents = await familyParents(this.prisma, upload.accountId);
    const consents = await Promise.all(
      [upload.accountId, ...parents.map((p) => p.id)].map((id) => this.consent.hasActiveConsent(id, DOCUMENT_AI_PROCESSING_CONSENT_TYPE)),
    );
    if (consents.includes(false)) {
      this.logger.warn(`[upload ${uploadId}] Account has no active AI-processing consent — not processing.`);
      await this.prisma.upload.update({
        where: { id: uploadId },
        data: { status: UploadStatus.FAILED, rejectionReason: "AI-processing consent is required before this can be read — grant consent and re-upload." },
      });
      return;
    }

    const childRows = await this.prisma.child.findMany({ where: { accountId: upload.accountId, deletedAt: null } });
    const children: FamilyChildLite[] = childRows.map((c) => ({ id: c.id, grade: c.grade, section: c.section }));
    const schoolId = deriveAccountSchoolId(childRows);

    // Brief §5 stage 3 / §8 / §9: cross-family reuse read path — an exact
    // (L1) or visually near-identical (L2) match against an already-shared
    // school document skips Claude entirely.
    if (schoolId) {
      const imageBuffer = await this.loadImageBufferForDedup(upload);
      const match = await this.canonicalReuse.findReusableMatch(schoolId, upload, imageBuffer);
      if (match) {
        this.logger.log(`[upload ${uploadId}] Cross-family reuse match — copying ${match.items.length} canonical item(s), skipping Claude.`);
        await this.prisma.upload.update({ where: { id: uploadId }, data: { canonicalDocumentId: match.canonicalDocumentId } });
        const copiedItems = match.items.map((ci) => ({ item: canonicalItemToExtractionItem(ci), canonicalItemId: ci.id }));
        await this.finishWithItems(upload.id, upload.groupId, copiedItems, match.possiblyCutOff, children, schoolId, upload.childIdHint);
        return;
      }
    }

    let finalResult: DocumentExtractionResponse;
    try {
      // L5 result cache (brief §8): same bytes + prompt version + model
      // already extracted once — reuse it rather than calling Claude again.
      // The second reading wins: it exists because the first wasn't good enough.
      const cached = await this.prisma.extractionRun.findFirst({
        where: { contentHash: upload.contentHash, promptVersion: EXTRACTION_PROMPT_VERSION, model: { in: [this.config.get("CLAUDE_MODEL"), this.config.get("CLAUDE_ESCALATION_MODEL")] } },
        orderBy: { escalated: "desc" },
      });

      if (cached) {
        this.logger.log(`[upload ${uploadId}] L5 cache hit (contentHash ${upload.contentHash.slice(0, 8)}…).`);
        finalResult = cached.resultJson as unknown as DocumentExtractionResponse;
      } else {
        const request = await this.buildExtractionRequest(upload, childRows, parents.flatMap((p) => p.displayName ?? []));
        const { final, runs } = await extractWithEscalation(this.aiProvider, request, this.config.get("EXTRACTION_CONFIDENCE_ESCALATION_MIN"));
        for (const run of runs) {
          // eslint-disable-next-line no-await-in-loop -- at most 2 runs (base + one escalation), order matters for audit trail
          await this.prisma.extractionRun.create({
            data: {
              uploadId: upload.id,
              contentHash: upload.contentHash,
              model: run.model,
              promptVersion: run.promptVersion,
              inputTokens: run.inputTokens,
              outputTokens: run.outputTokens,
              cachedTokens: run.cachedTokens,
              latencyMs: run.latencyMs,
              escalated: run.model === this.config.get("CLAUDE_ESCALATION_MODEL"),
              resultJson: run as unknown as object,
            },
          });
        }
        finalResult = final;
      }
    } catch (error) {
      this.logger.error(`[upload ${uploadId}] Extraction failed`, error instanceof Error ? error.stack : String(error));
      await this.prisma.upload.update({
        where: { id: uploadId },
        data: { status: UploadStatus.FAILED, rejectionReason: "Processing could not be completed." },
      });
      return;
    }

    // D20/D21/"academic check" (brief §5 stage 5): nothing to add.
    if (!finalResult.is_academic || finalResult.items.length === 0) {
      await this.prisma.upload.update({
        where: { id: uploadId },
        data: { status: UploadStatus.COMPLETED, rejectionReason: "No academic items were found in this document." },
      });
      return;
    }

    // D20: "Circulars whose dates are all in the past add no items; the
    // parent is told it is an old notice." Only evaluated when at least one
    // item has a resolved date — an all-undated circular can't be judged
    // old or current, so it falls through to normal processing.
    if (isOldNotice(finalResult.items as ExtractionItem[])) {
      await this.prisma.upload.update({
        where: { id: uploadId },
        data: { status: UploadStatus.COMPLETED, rejectionReason: "This circular's dates have all already passed — nothing was added." },
      });
      return;
    }

    const freshItems = (finalResult.items as ExtractionItem[]).map((item) => ({ item, canonicalItemId: null }));
    const createdCount = await this.finishWithItems(
      upload.id,
      upload.groupId,
      freshItems,
      finalResult.possibly_cut_off,
      children,
      schoolId,
      upload.childIdHint,
    );

    // Brief §5 stage 7.2 / §9 write path — only for a document this family
    // itself just had freshly extracted (never for an upload that came from
    // the reuse read path above, which already points at an existing
    // canonical record).
    if (schoolId && createdCount > 0) {
      const imageBuffer = await this.loadImageBufferForDedup(upload);
      const canonicalId = await this.canonicalReuse.recordIfEligible(schoolId, upload, imageBuffer, finalResult);
      if (canonicalId) {
        await this.prisma.upload.update({ where: { id: uploadId }, data: { canonicalDocumentId: canonicalId } });
      }
    }
  }

  /// Shared tail of both the cross-family-reuse path and the fresh-Claude
  /// path: create family_items, flag event-level possible duplicates (brief
  /// §8), mark the upload REVIEW_REQUIRED, and notify unless a sibling
  /// upload in the same D15 group already has a pending review card.
  private async finishWithItems(
    uploadId: string,
    groupId: string,
    items: Array<{ item: ExtractionItem; canonicalItemId: string | null }>,
    possiblyCutOff: boolean,
    children: FamilyChildLite[],
    schoolId: string | null,
    childIdHint: string | null,
  ): Promise<number> {
    // The parent may have deleted the document while it was being read.
    const current = await this.prisma.upload.findUnique({ where: { id: uploadId } });
    if (!current || current.deletedAt) return 0;
    // Or the family's documents may have moved to another account.
    const { accountId } = current;

    const createdCount = await this.createFamilyItems(uploadId, accountId, items, possiblyCutOff, children, schoolId, childIdHint);

    await this.prisma.upload.update({ where: { id: uploadId }, data: { status: UploadStatus.REVIEW_REQUIRED } });

    if (createdCount === 0) return 0;

    // D15: a second upload in the same still-pending review group is "one
    // more page added" to the same review card, not a fresh notification.
    const siblingPending = await this.prisma.familyItem.findFirst({
      where: { upload: { groupId, id: { not: uploadId } }, reviewStatus: FamilyItemReviewStatus.PENDING_REVIEW },
    });
    if (!siblingPending) {
      await this.notifications.notifyDocumentReadyForReview(accountId, uploadId, createdCount);
    }
    return createdCount;
  }

  private async loadImageBufferForDedup(upload: { storageKeyProcessing: string | null; mimeType: string | null }): Promise<Buffer | null> {
    if (!upload.storageKeyProcessing || upload.mimeType === "application/pdf") return null;
    try {
      return await this.storage.getObject(upload.storageKeyProcessing);
    } catch {
      return null;
    }
  }

  private async buildExtractionRequest(
    upload: { id: string; rawText: string | null; storageKeyProcessing: string | null; mimeType: string | null },
    children: Array<{ firstName: string; lastName: string | null }>,
    parentNames: string[],
  ): Promise<DocumentExtractionRequest> {
    const context = { knownChildren: children.map((c) => c.firstName) };

    if (upload.rawText) {
      return { promptVersion: EXTRACTION_PROMPT_VERSION, text: maskPii(upload.rawText, children, parentNames), context };
    }

    if (!upload.storageKeyProcessing) {
      throw new Error(`Upload ${upload.id} has neither rawText nor storageKeyProcessing — nothing to process.`);
    }

    const buffer = await this.storage.getObject(upload.storageKeyProcessing);

    if (upload.mimeType === "application/pdf") {
      const pdfText = await extractPdfTextLayer(buffer);
      if (pdfText.hasUsableTextLayer) {
        return { promptVersion: EXTRACTION_PROMPT_VERSION, text: maskPii(pdfText.text, children, parentNames), context };
      }
      // No usable text layer — brief §5 stage 4's "render to images / use
      // image directly" branch; Claude reads the PDF bytes natively
      // (ClaudeDocumentAiProvider sends mimeType=application/pdf as a
      // "document" content block) — image path names on the page can't be
      // masked (brief §14), same limitation the brief itself documents.
      return { promptVersion: EXTRACTION_PROMPT_VERSION, images: [{ data: buffer, mimeType: "application/pdf" }], context };
    }

    return { promptVersion: EXTRACTION_PROMPT_VERSION, images: [{ data: buffer, mimeType: upload.mimeType ?? "image/jpeg" }], context };
  }

  /// Brief §5 stage 7: each extracted (or canonical-copied) item becomes one
  /// family_items row, per-item child matching (D18/D24, "never guess")
  /// raising a CHILD review question when ambiguous, a SECTION_LABEL
  /// question when an unresolved D19 label blocks matching, and a DATE
  /// review question when an actionable item has no resolved date (D25).
  /// Also flags event-level possible duplicates (brief §8/D23): a prior
  /// unrejected item for the same child with a similar title, matching the
  /// new item's date exactly, or (for an undated item) due in the future.
  private async createFamilyItems(
    uploadId: string,
    accountId: string,
    items: Array<{ item: ExtractionItem; canonicalItemId: string | null }>,
    possiblyCutOff: boolean,
    children: FamilyChildLite[],
    schoolId: string | null,
    childIdHint: string | null,
  ): Promise<number> {
    let created = 0;
    for (const { item, canonicalItemId } of items) {
      const sectionDefault = await this.lookupSectionDefault(schoolId, item.audience.school_section_label);
      const match = matchChildForItemWithHint(item.audience, children, sectionDefault, childIdHint);
      const childId = match.kind === "matched" ? match.childId : null;

      const duplicateOfId = await this.findPossibleDuplicate(accountId, childId, item);

      // eslint-disable-next-line no-await-in-loop -- items must be created in document order; each is independent but small in number
      const familyItem = await this.prisma.familyItem.create({
        data: {
          accountId,
          uploadId,
          canonicalItemId,
          childId,
          itemType: item.item_type,
          category: item.category,
          title: item.title,
          titleEn: item.title_en,
          schoolSectionLabel: item.audience.school_section_label,
          grades: item.audience.grades,
          sections: item.audience.sections,
          dateStart: item.date_start ? new Date(item.date_start) : null,
          dateEnd: item.date_end ? new Date(item.date_end) : null,
          time: item.time,
          requirements: item.requirements,
          parentAction: item.parent_action,
          details: item.details,
          sourceQuote: item.source_quote,
          confidence: item.confidence,
          possiblyCutOff,
          reviewStatus: FamilyItemReviewStatus.PENDING_REVIEW,
          possibleDuplicateOfId: duplicateOfId,
        },
      });
      created += 1;

      if (match.kind === "ambiguous_child") {
        // eslint-disable-next-line no-await-in-loop
        await this.prisma.reviewQuestion.create({
          data: { familyItemId: familyItem.id, questionType: ReviewQuestionType.CHILD, status: ReviewQuestionStatus.OPEN },
        });
      } else if (match.kind === "ambiguous_section_label") {
        // eslint-disable-next-line no-await-in-loop
        await this.prisma.reviewQuestion.create({
          data: { familyItemId: familyItem.id, questionType: ReviewQuestionType.SECTION_LABEL, status: ReviewQuestionStatus.OPEN },
        });
      }
      // D25: a relative date with no visible sent date stays null — surface
      // it as a question for actionable item types rather than guessing.
      if (!item.date_start && (item.item_type === "event" || item.item_type === "deadline")) {
        // eslint-disable-next-line no-await-in-loop
        await this.prisma.reviewQuestion.create({
          data: { familyItemId: familyItem.id, questionType: ReviewQuestionType.DATE, status: ReviewQuestionStatus.OPEN },
        });
      }
    }
    return created;
  }

  /// D19: a school_section_label resolves automatically, with no review
  /// question, only once it's the school's learned default (3+ matching
  /// parent answers, or an admin override) — never guessed from the label
  /// text itself, and never looked up at all when the uploading family's
  /// school is unknown (brief: "never guess").
  private async lookupSectionDefault(schoolId: string | null, label: string | null): Promise<SchoolSectionDefault | null> {
    if (!schoolId || !label) return null;
    const row = await this.prisma.schoolSectionMap.findUnique({ where: { schoolId_label: { schoolId, label } } });
    if (!row || !row.isDefault) return null;
    return { label: row.label, resolvedGrades: row.resolvedGrades, resolvedSections: row.resolvedSections };
  }

  /// Brief §8 "Event-level deduplication" + D23 (undated follow-up merges
  /// into the existing event's details): never merges silently, only flags
  /// `possibleDuplicateOfId` for the parent to confirm in review.
  private async findPossibleDuplicate(accountId: string, childId: string | null, item: ExtractionItem): Promise<string | null> {
    const candidates = await this.prisma.familyItem.findMany({
      where: {
        accountId,
        childId,
        deletedAt: null,
        reviewStatus: { not: FamilyItemReviewStatus.REJECTED },
      },
    });

    const threshold = this.config.get("DUPLICATE_TITLE_SIMILARITY_MIN");
    const now = new Date();
    for (const candidate of candidates) {
      if (titleSimilarity(candidate.title, item.title) < threshold) continue;
      if (item.date_start) {
        const itemDate = new Date(item.date_start);
        if (candidate.dateStart && isSameCalendarDate(candidate.dateStart, itemDate)) return candidate.id;
      } else if (candidate.dateStart && candidate.dateStart >= now) {
        // D23: an undated item (e.g. a follow-up giving details of an
        // earlier event) matched by title against an upcoming event.
        return candidate.id;
      }
    }
    return null;
  }
}

function canonicalItemToExtractionItem(item: CanonicalItemLike): ExtractionItem {
  return {
    item_type: item.itemType as ExtractionItem["item_type"],
    category: item.category as ExtractionItem["category"],
    title: item.title,
    title_en: item.titleEn,
    audience: { school_section_label: item.schoolSectionLabel, grades: item.grades, sections: item.sections },
    date_start: item.dateStart ? item.dateStart.toISOString().slice(0, 10) : null,
    date_end: item.dateEnd ? item.dateEnd.toISOString().slice(0, 10) : null,
    time: item.time,
    requirements: item.requirements,
    parent_action: item.parentAction,
    details: item.details,
    source_quote: item.sourceQuote,
    confidence: Number(item.confidence),
  };
}

function isOldNotice(items: ExtractionItem[]): boolean {
  const dated = items.filter((item): item is ExtractionItem & { date_start: string } => item.date_start !== null);
  if (dated.length === 0) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return dated.every((item) => new Date(item.date_start) < today);
}

function isSameCalendarDate(a: Date, b: Date): boolean {
  return a.getUTCFullYear() === b.getUTCFullYear() && a.getUTCMonth() === b.getUTCMonth() && a.getUTCDate() === b.getUTCDate();
}
