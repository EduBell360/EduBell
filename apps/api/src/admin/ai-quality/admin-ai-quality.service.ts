import { Injectable } from "@nestjs/common";
import { ChangeType, CreatedByType } from "@edubell/shared-types";
import { PrismaService } from "../../database/prisma.service";
import {
  AI_QUALITY_STAGE_ORDER,
  type AiQualityConfidenceDistributionDto,
  type AiQualityCorrectionRateDto,
  type AiQualityFailureRateDto,
  type AiQualityFunnelDto,
  type AiQualityQueryDto,
  type ConfidenceBucketDto,
  type ParentCorrectionExampleDto,
} from "./dto/ai-quality.dto";

/// Confidence-score bucket boundaries (documented on ConfidenceBucketDto):
/// [min, max) for every bucket except the last, which is [min, max]. These
/// four buckets were picked as clean, evenly-recognizable cut points, not
/// derived from CONFIDENCE_AUTO_ACCEPT_MIN/CONFIDENCE_REVIEW_MIN — the
/// distribution is meant to show the whole score range at a glance, not
/// just where the routing thresholds happen to sit.
const CONFIDENCE_BUCKETS: Array<{ label: string; min: number; max: number }> = [
  { label: "0.0–0.5", min: 0, max: 0.5 },
  { label: "0.5–0.7", min: 0.5, max: 0.7 },
  { label: "0.7–0.9", min: 0.7, max: 0.9 },
  { label: "0.9–1.0", min: 0.9, max: 1.0 },
];

interface StageStatusGroup {
  stage: string;
  status: string;
  _count: number;
}

interface EventChangeHistoryRow {
  eventId: string;
  changedBy: string;
  changeType: string;
  fieldName: string | null;
  oldValue: string | null;
  newValue: string | null;
  changedAt: Date;
}

interface EventRow {
  id: string;
  title: string;
  createdBy: string;
  extractionConfidence: unknown;
}

const MAX_CORRECTION_EXAMPLES = 10;

/// AI Quality (Phase 3, Module 5) — read side over the per-stage
/// DocumentProcessingJob rows Part A of this same phase started writing,
/// plus Event.extractionConfidence/EventChangeHistory for the confidence
/// distribution and parent-correction-rate views. Every method here is
/// aggregate-only (spec §44-45) — no id/name/phone ever appears except the
/// event id/title inside the small, capped `examples` list, which is the
/// one place this module intentionally surfaces individual rows (an
/// example of *what* was corrected, not who corrected it).
///
/// Known, accepted gap (flagged, not solved this pass): no per-signal
/// (ocr/ai/childMatch/completeness/dateValidity) confidence breakdown is
/// reconstructable after the fact — only the combined
/// Event.extractionConfidence and DocumentProcessingJob.ocrConfidence are
/// queryable. A full per-signal history would need a schema change.
@Injectable()
export class AdminAiQualityService {
  constructor(private readonly prisma: PrismaService) {}

  async getFunnel(query: AiQualityQueryDto): Promise<AiQualityFunnelDto> {
    const grouped = await this.groupJobsByStageAndStatus(query);
    return {
      stages: AI_QUALITY_STAGE_ORDER.map((stage) => this.toFunnelEntry(stage, grouped)),
      generatedAt: new Date(),
    };
  }

  async getFailureRates(query: AiQualityQueryDto): Promise<AiQualityFailureRateDto> {
    // Shares the same underlying (stage, status) grouped query as
    // getFunnel — failure rate is just a different projection of it.
    const grouped = await this.groupJobsByStageAndStatus(query);
    return {
      stages: AI_QUALITY_STAGE_ORDER.map((stage) => {
        const entry = this.toFunnelEntry(stage, grouped);
        return {
          stage,
          failed: entry.failed,
          total: entry.total,
          failureRate: entry.total > 0 ? entry.failed / entry.total : 0,
        };
      }),
    };
  }

  /// Manual bucketing over a `findMany` of just the confidence field,
  /// rather than `groupBy` — chosen because `groupBy` groups by exact
  /// value, not by range, so it can't produce range buckets on its own;
  /// bucketing the fetched values in JS is simpler here than layering a
  /// second aggregation on top of groupBy's exact-match output.
  ///
  /// The `where` clause below only applies the date-range filter (a
  /// `null` extractionConfidence is filtered out in JS, not via a Prisma
  /// `{ not: null }` clause) — this keeps the query shape one
  /// FakePrismaService already supports (its `matchesWhere` recognizes
  /// `gt`/`lt`/`in`/exact-match/`null`, but not `{ not: ... }`), at the
  /// cost of fetching a few extra (confidence-less, e.g. parent-manual)
  /// rows that are then discarded client-side. Since only one column is
  /// selected, the extra rows are cheap.
  async getConfidenceDistribution(query: AiQualityQueryDto): Promise<AiQualityConfidenceDistributionDto> {
    const where = this.dateRangeWhere(query, "createdAt");
    const events = (await this.prisma.event.findMany({
      where,
      select: { extractionConfidence: true },
    })) as unknown as Array<{ extractionConfidence: unknown }>;

    const confidences = events
      .map((event) => event.extractionConfidence)
      .filter((value): value is number | string => value != null)
      .map((value) => Number(value));

    const buckets: ConfidenceBucketDto[] = CONFIDENCE_BUCKETS.map(({ label, min, max }, index) => {
      const isLastBucket = index === CONFIDENCE_BUCKETS.length - 1;
      const count = confidences.filter((value) => (isLastBucket ? value >= min && value <= max : value >= min && value < max)).length;
      return { label, min, max, count };
    });

    return { buckets, totalEvents: confidences.length };
  }

  async getParentCorrectionRate(query: AiQualityQueryDto): Promise<AiQualityCorrectionRateDto> {
    const dateWhere = this.dateRangeWhere(query, "createdAt");

    const [denominator, numerator] = await Promise.all([
      this.prisma.event.count({ where: { ...dateWhere, createdBy: CreatedByType.SYSTEM } }),
      this.prisma.event.count({ where: { ...dateWhere, createdBy: CreatedByType.SYSTEM, updatedBy: CreatedByType.PARENT } }),
    ]);

    const examples = await this.buildCorrectionExamples(query);

    return {
      numerator,
      denominator,
      rate: denominator > 0 ? numerator / denominator : 0,
      examples,
    };
  }

  private async groupJobsByStageAndStatus(query: AiQualityQueryDto): Promise<StageStatusGroup[]> {
    const where = this.dateRangeWhere(query, "createdAt");
    const grouped = await this.prisma.documentProcessingJob.groupBy({
      by: ["stage", "status"],
      where,
      _count: true,
    });
    return grouped as unknown as StageStatusGroup[];
  }

  private toFunnelEntry(stage: string, grouped: StageStatusGroup[]) {
    const rows = grouped.filter((group) => group.stage === stage);
    const countFor = (status: string) => rows.find((row) => row.status === status)?._count ?? 0;
    const completed = countFor("COMPLETED");
    const failed = countFor("FAILED");
    const skipped = countFor("SKIPPED");
    return { stage, completed, failed, skipped, total: completed + failed + skipped };
  }

  /// Pulls parent-authored field corrections on AI-created events (spec):
  /// EventChangeHistory rows with changedBy=PARENT, changeType=UPDATE,
  /// fieldName not null and not "confidenceOutcome" (that field moves via
  /// /events/:id/confirm and doesn't represent a parent correcting the
  /// AI's extracted content), joined back to their event — kept only when
  /// the event itself was AI-created (createdBy=SYSTEM), since a
  /// parent-authored edit to a parent-created event isn't a "correction"
  /// in this module's sense. The date window (if any) applies to the
  /// change's own changedAt, not the underlying event's createdAt — this
  /// list is "corrections that happened in this window", not "corrections
  /// on events created in this window".
  private async buildCorrectionExamples(query: AiQualityQueryDto): Promise<ParentCorrectionExampleDto[]> {
    const historyWhere = this.dateRangeWhere(query, "changedAt") as Record<string, unknown>;
    historyWhere.changedBy = CreatedByType.PARENT;
    historyWhere.changeType = ChangeType.UPDATE;

    const rows = (await this.prisma.eventChangeHistory.findMany({
      where: historyWhere,
      orderBy: { changedAt: "desc" },
    })) as unknown as EventChangeHistoryRow[];

    const candidates = rows.filter((row) => row.fieldName != null && row.fieldName !== "confidenceOutcome");

    const examples: ParentCorrectionExampleDto[] = [];
    for (const row of candidates) {
      if (examples.length >= MAX_CORRECTION_EXAMPLES) break;
      const event = (await this.prisma.event.findUnique({ where: { id: row.eventId } })) as unknown as EventRow | null;
      if (!event || event.createdBy !== CreatedByType.SYSTEM) continue;
      examples.push({
        eventId: row.eventId,
        eventTitle: event.title,
        fieldName: row.fieldName as string,
        oldValue: row.oldValue,
        newValue: row.newValue,
        changedAt: row.changedAt,
      });
    }
    return examples;
  }

  /// `gt`/`lt` (exclusive), matching every other admin search DTO's
  /// date-range convention in this codebase (e.g. AdminDocumentSearchQueryDto,
  /// AdminEventSearchQueryDto) and FakePrismaService's own range-matching
  /// support — not `gte`/`lte`, which the fake doesn't recognize.
  private dateRangeWhere(query: AiQualityQueryDto, field: string): Record<string, unknown> {
    if (!query.from && !query.to) return {};
    return {
      [field]: {
        ...(query.from ? { gt: new Date(query.from) } : {}),
        ...(query.to ? { lt: new Date(query.to) } : {}),
      },
    };
  }
}
