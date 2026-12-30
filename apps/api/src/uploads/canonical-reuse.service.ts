import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";
import { AppConfigService } from "../config/app-config.service";
import type { DocumentExtractionResponse } from "../providers/ai/document-ai-provider.interface";
import { perceptualHash } from "./perceptual-hash";
import { textFingerprint } from "./simhash";
import { hammingDistanceHex } from "./hash-distance";

interface CanonicalItemRow {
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

export interface CanonicalMatch {
  canonicalDocumentId: string;
  possiblyCutOff: boolean;
  items: CanonicalItemRow[];
}

/// Any family's edit disagreeing with a shared canonical item is normal
/// (edits happen); 3+ families independently making the *same* correction
/// (D19's own "3 matching answers" convention, reused here) is a signal the
/// canonical extraction itself was wrong, not this one family's edit.
const REPEATED_CORRECTION_THRESHOLD = 3;

/// Brief D10/§9: cross-family reuse of extraction for school-wide
/// documents. Owns both directions: findReusableMatch() is stage 3's
/// pre-Claude read path (skip the Claude call entirely when this exact or
/// visually-matching document was already processed for this school);
/// recordIfEligible() is stage 7's post-Claude write path (the first
/// eligible upload of a document becomes the shared canonical record future
/// families' uploads can match against).
///
/// L3 (text fingerprint) deliberately isn't part of findReusableMatch()'s
/// pre-Claude check for the image path — brief §8's own table marks L3
/// "after extraction for images" precisely because there's no transcript to
/// fingerprint before Claude has read the image. Its practical effect: an
/// image upload that's visually different from an already-canonical image
/// (so L2 misses it) but textually identical (e.g. a typed copy of the same
/// circular) still calls Claude once for itself, then recordIfEligible()'s
/// own L3 check recognizes it as the same document and links it to the
/// existing canonical row instead of creating a duplicate — the saving is
/// "no second canonical document", not "skip this one Claude call".
@Injectable()
export class CanonicalReuseService {
  private readonly logger = new Logger(CanonicalReuseService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
  ) {}

  /// Brief §9 eligibility table. `contains_child_name`/`doc_type`/
  /// `doc_confidence`/`audience_scope` are the only structured signals the
  /// §11 extraction schema actually reports — "no roll numbers, marks or
  /// per-student fee amounts detected" has no dedicated field, so
  /// `contains_child_name` stands in as the one available personal-data
  /// signal (documented here rather than invented as a separate detector).
  isEligibleForReuse(result: {
    doc_type: string;
    audience_scope: string;
    contains_child_name: boolean;
    doc_confidence: number;
  }): boolean {
    if (result.contains_child_name) return false;
    if (result.doc_type === "report_card") return false;
    if (result.doc_confidence < this.config.get("EXTRACTION_CONFIDENCE_ESCALATION_MIN")) return false;
    return result.audience_scope === "school_wide" || result.audience_scope === "class";
  }

  /// Stage 3 pre-Claude check (brief §8 L1 then L2, school-scoped). Returns
  /// null (meaning: proceed to Claude as normal) whenever schoolId is
  /// unknown, no match is eligible, or imageBuffer is absent for a non-PDF
  /// upload (L2 needs real image bytes).
  async findReusableMatch(
    schoolId: string,
    upload: { contentHash: string; mimeType: string | null },
    imageBuffer: Buffer | null,
  ): Promise<CanonicalMatch | null> {
    const byHash = await this.prisma.canonicalDocument.findFirst({
      where: { schoolId, contentHash: upload.contentHash, eligibleForReuse: true },
    });
    if (byHash) return this.loadMatch(byHash.id, byHash.possiblyCutOff);

    if (imageBuffer && upload.mimeType !== "application/pdf") {
      const hash = await perceptualHash(imageBuffer);
      const maxDistance = this.config.get("PERCEPTUAL_HASH_MAX_HAMMING_DISTANCE");
      const candidates = await this.prisma.canonicalDocument.findMany({
        where: { schoolId, eligibleForReuse: true, perceptualHash: { not: null } },
      });
      const match = candidates.find((c) => c.perceptualHash && hammingDistanceHex(hash, c.perceptualHash) <= maxDistance);
      if (match) {
        // Backfill — the matched row may predate this one's own L2 write
        // (e.g. it was first recorded via a text-layer PDF, never an
        // image), so a future image match has a hash to compare against.
        if (!match.perceptualHash) await this.prisma.canonicalDocument.update({ where: { id: match.id }, data: { perceptualHash: hash } });
        return this.loadMatch(match.id, match.possiblyCutOff);
      }
    }

    return null;
  }

  /// Stage 7 post-Claude write path. Returns the canonical_document id (new
  /// or matched-existing) when this result is eligible, or null when it
  /// isn't (nothing is written). Safe to call even when findReusableMatch()
  /// already matched this content via L1/L2 earlier in the same handler —
  /// the L1 check here just returns the existing row instead of duplicating
  /// it; in practice the caller only reaches this path when there was no
  /// earlier match (see UploadExtractionListener).
  async recordIfEligible(
    schoolId: string,
    upload: { contentHash: string; mimeType: string | null },
    imageBuffer: Buffer | null,
    result: DocumentExtractionResponse,
  ): Promise<string | null> {
    if (!this.isEligibleForReuse(result)) return null;

    const existingByHash = await this.prisma.canonicalDocument.findFirst({ where: { schoolId, contentHash: upload.contentHash } });
    if (existingByHash) return existingByHash.id;

    const fingerprint = textFingerprint(result.transcript);
    const maxTextDistance = this.config.get("TEXT_FINGERPRINT_MAX_HAMMING_DISTANCE");
    const candidates = await this.prisma.canonicalDocument.findMany({ where: { schoolId, textFingerprint: { not: null } } });
    const existingByFingerprint = candidates.find((c) => c.textFingerprint && hammingDistanceHex(fingerprint, c.textFingerprint) <= maxTextDistance);
    if (existingByFingerprint) return existingByFingerprint.id;

    const perceptual = imageBuffer && upload.mimeType !== "application/pdf" ? await perceptualHash(imageBuffer) : null;

    const created = await this.prisma.canonicalDocument.create({
      data: {
        schoolId,
        contentHash: upload.contentHash,
        perceptualHash: perceptual,
        textFingerprint: fingerprint,
        transcript: result.transcript,
        docType: result.doc_type,
        audienceScope: result.audience_scope,
        docConfidence: result.doc_confidence,
        possiblyCutOff: result.possibly_cut_off,
        eligibleForReuse: true,
      },
    });

    for (const item of result.items) {
      // eslint-disable-next-line no-await-in-loop -- small, fixed-size per-document item list; no benefit to parallelizing
      await this.prisma.canonicalItem.create({
        data: {
          canonicalDocumentId: created.id,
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
        },
      });
    }

    return created.id;
  }

  /// Brief §9: "any family can report a reused item, which stops further
  /// reuse until reviewed", and "repeated identical corrections flag the
  /// canonical record for internal review" — both just mean this document
  /// should stop being offered for reuse; `eligibleForReuse` is the single
  /// switch for that (no separate "flagged" column needed). The
  /// distinctly-markered ERROR log mirrors this repo's own
  /// no-paging-vendor-exists alert precedent (postgres-queue.provider.ts's
  /// POISON_QUEUE marker).
  async flagForReview(canonicalDocumentId: string, reason: string): Promise<void> {
    await this.prisma.canonicalDocument.update({ where: { id: canonicalDocumentId }, data: { eligibleForReuse: false } });
    this.logger.error(`CANONICAL_FLAGGED_FOR_REVIEW: canonical_document ${canonicalDocumentId} — ${reason}`);
  }

  /// Called once per parent edit on a family_item copied from a canonical
  /// item (FamilyItemsService.update()). Counts how many *distinct* family
  /// items linked to the same canonical item independently made the exact
  /// same (fieldName, newValue) correction — not how many edits total — so
  /// one family repeatedly fiddling with the same field doesn't trip this.
  async recordCorrectionAndMaybeFlag(canonicalItemId: string, fieldName: string, newValue: string | null): Promise<void> {
    const siblings = await this.prisma.familyItem.findMany({ where: { canonicalItemId }, select: { id: true } });
    const siblingIds = siblings.map((s) => s.id);
    if (siblingIds.length === 0) return;

    const matchingFeedback = await this.prisma.reviewFeedback.findMany({
      where: { familyItemId: { in: siblingIds }, fieldName, newValue },
    });
    const distinctFamilyItems = new Set(matchingFeedback.map((f) => f.familyItemId));
    if (distinctFamilyItems.size < REPEATED_CORRECTION_THRESHOLD) return;

    const canonicalItem = await this.prisma.canonicalItem.findUnique({ where: { id: canonicalItemId } });
    if (!canonicalItem) return;
    await this.flagForReview(
      canonicalItem.canonicalDocumentId,
      `${distinctFamilyItems.size} families independently corrected "${fieldName}" to the same value`,
    );
  }

  private async loadMatch(canonicalDocumentId: string, possiblyCutOff: boolean): Promise<CanonicalMatch> {
    const items = await this.prisma.canonicalItem.findMany({ where: { canonicalDocumentId } });
    return { canonicalDocumentId, possiblyCutOff, items: items as CanonicalItemRow[] };
  }
}
