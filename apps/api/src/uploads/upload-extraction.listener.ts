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
import { maskPii } from "./pii-masker";
import { matchChildForItem, type FamilyChildLite } from "./item-child-matcher";

interface UploadProcessRequestedPayload {
  uploadId: string;
  accountId: string;
}

/// Brief §5 stages 3-7, entirely in-process (D12: stay in Node) — no
/// worker-bound HTTP-polling leg exists for this queue (see QUEUE_NAMES'
/// doc comment); this listener IS the worker for the new pipeline.
///
/// Order: L5 result cache check -> (stage 4) pick text vs image path,
/// masking the text path -> (stage 5/6) Haiku extraction with escalation
/// and §11 schema validation (both already inside ClaudeDocumentAiProvider)
/// -> (stage 7) write family_items + review questions, notify.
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
  ) {}

  onModuleInit(): void {
    this.queue.subscribe<UploadProcessRequestedPayload>(QUEUE_NAMES.UPLOAD_PROCESS_REQUESTED, async (message) => {
      await this.handle(message.body);
    });
  }

  private async handle(payload: UploadProcessRequestedPayload): Promise<void> {
    const upload = await this.prisma.upload.findUnique({ where: { id: payload.uploadId } });
    if (!upload) {
      this.logger.warn(`Received process request for unknown upload ${payload.uploadId} — ignoring.`);
      return;
    }
    // Idempotency (brief §14's "every job idempotent via L5" + this repo's
    // own convention elsewhere) — a redelivered message for an upload
    // already past PROCESSING is a no-op.
    if (upload.status !== UploadStatus.PROCESSING) {
      this.logger.warn(`Upload ${upload.id} is already past the process stage (status=${upload.status}) — ignoring duplicate.`);
      return;
    }

    const account = await this.prisma.account.findUnique({ where: { id: upload.accountId } });
    const childRows = await this.prisma.child.findMany({ where: { accountId: upload.accountId, deletedAt: null } });

    let finalResult: DocumentExtractionResponse;
    try {
      // L5 result cache (brief §8): same bytes + prompt version + model
      // already extracted once — reuse it rather than calling Claude again.
      const cached = await this.prisma.extractionRun.findFirst({
        where: { contentHash: upload.contentHash, promptVersion: EXTRACTION_PROMPT_VERSION, model: this.config.get("CLAUDE_MODEL"), escalated: false },
        orderBy: { createdAt: "desc" },
      });

      if (cached) {
        this.logger.log(`L5 cache hit for upload ${upload.id} (contentHash ${upload.contentHash.slice(0, 8)}…).`);
        finalResult = cached.resultJson as unknown as DocumentExtractionResponse;
      } else {
        const request = await this.buildExtractionRequest(upload, childRows, account?.displayName ?? null);
        const { final, runs } = await extractWithEscalation(this.aiProvider, request, this.config.get("EXTRACTION_CONFIDENCE_ESCALATION_MIN"));
        for (const run of runs) {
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
      this.logger.error(`Extraction failed for upload ${upload.id}`, error instanceof Error ? error.stack : String(error));
      await this.prisma.upload.update({
        where: { id: upload.id },
        data: { status: UploadStatus.FAILED, rejectionReason: "Processing could not be completed." },
      });
      return;
    }

    // D20/D21/"academic check" (brief §5 stage 5): nothing to add.
    if (!finalResult.is_academic || finalResult.items.length === 0) {
      await this.prisma.upload.update({
        where: { id: upload.id },
        data: { status: UploadStatus.COMPLETED, rejectionReason: "No academic items were found in this document." },
      });
      return;
    }

    const children: FamilyChildLite[] = childRows.map((c) => ({ id: c.id, grade: c.grade, section: c.section }));
    const createdCount = await this.createFamilyItems(upload.id, upload.accountId, finalResult, children);

    await this.prisma.upload.update({ where: { id: upload.id }, data: { status: UploadStatus.REVIEW_REQUIRED } });

    if (createdCount === 0) return;

    // D15: a second upload in the same still-pending review group is "one
    // more page added" to the same review card, not a fresh notification.
    const siblingPending = await this.prisma.familyItem.findFirst({
      where: { upload: { groupId: upload.groupId, id: { not: upload.id } }, reviewStatus: FamilyItemReviewStatus.PENDING_REVIEW },
    });
    if (!siblingPending) {
      await this.notifications.notifyDocumentReadyForReview(upload.accountId, upload.id, createdCount);
    }
  }

  private async buildExtractionRequest(
    upload: { id: string; rawText: string | null; storageKeyProcessing: string | null; mimeType: string | null },
    children: Array<{ firstName: string; lastName: string | null }>,
    parentDisplayName: string | null,
  ): Promise<DocumentExtractionRequest> {
    const context = { knownChildren: children.map((c) => c.firstName) };

    if (upload.rawText) {
      return { promptVersion: EXTRACTION_PROMPT_VERSION, text: maskPii(upload.rawText, children, parentDisplayName), context };
    }

    if (!upload.storageKeyProcessing) {
      throw new Error(`Upload ${upload.id} has neither rawText nor storageKeyProcessing — nothing to process.`);
    }

    const buffer = await this.storage.getObject(upload.storageKeyProcessing);

    if (upload.mimeType === "application/pdf") {
      const pdfText = await extractPdfTextLayer(buffer);
      if (pdfText.hasUsableTextLayer) {
        return { promptVersion: EXTRACTION_PROMPT_VERSION, text: maskPii(pdfText.text, children, parentDisplayName), context };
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

  /// Brief §5 stage 7: each extracted item becomes one family_items row,
  /// per-item child matching (D18/D24, "never guess") raising a CHILD
  /// review question when ambiguous, and a DATE review question when an
  /// actionable item has no resolved date (D25).
  private async createFamilyItems(
    uploadId: string,
    accountId: string,
    result: DocumentExtractionResponse,
    children: FamilyChildLite[],
  ): Promise<number> {
    let created = 0;
    for (const item of result.items as ExtractionItem[]) {
      // school_section_map (D19) lands in step 6 of the build order — until
      // then, a school_section_label with no explicit grades/sections
      // always raises a CHILD review question rather than guessing.
      const match = matchChildForItem(item.audience, children, null);
      const childId = match.kind === "matched" ? match.childId : null;

      const familyItem = await this.prisma.familyItem.create({
        data: {
          accountId,
          uploadId,
          childId,
          itemType: item.item_type,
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
          possiblyCutOff: result.possibly_cut_off,
          reviewStatus: FamilyItemReviewStatus.PENDING_REVIEW,
        },
      });
      created += 1;

      if (match.kind === "ambiguous") {
        await this.prisma.reviewQuestion.create({
          data: { familyItemId: familyItem.id, questionType: ReviewQuestionType.CHILD, status: ReviewQuestionStatus.OPEN },
        });
      }
      // D25: a relative date with no visible sent date stays null — surface
      // it as a question for actionable item types rather than guessing.
      if (!item.date_start && (item.item_type === "event" || item.item_type === "deadline")) {
        await this.prisma.reviewQuestion.create({
          data: { familyItemId: familyItem.id, questionType: ReviewQuestionType.DATE, status: ReviewQuestionStatus.OPEN },
        });
      }
    }
    return created;
  }
}
