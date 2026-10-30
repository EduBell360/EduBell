import { Injectable, NotFoundException } from "@nestjs/common";
import { ConfidenceOutcome, CreatedByType, EventStatus, EventType, InputSourceType, OriginType, ProcessingMethodType } from "@edubell/shared-types";
import { PrismaService } from "../../database/prisma.service";
import type { Paginated } from "../dto/pagination.dto";
import { AdminEventHistoryService } from "./admin-event-history.service";
import type { AdminEventDetailDto, AdminEventSearchQueryDto, AdminEventSummaryDto } from "./dto/admin-event.dto";

interface EventRow {
  id: string;
  childId: string | null;
  title: string;
  eventType: string;
  startDateTime: Date | null;
  endDateTime: Date | null;
  deadline: Date | null;
  sourceDocumentId: string | null;
  extractionConfidence: unknown;
  confidenceOutcome: string | null;
  confidenceReasons: unknown;
  createdBy: string;
  inputSource: string;
  origin: string;
  processingMethod: string;
  updatedBy: string;
  status: string;
  createdAt: Date;
}

interface ChildRow {
  id: string;
  accountId: string;
}

interface DocumentRow {
  id: string;
  status: string;
}

/// Events (Phase 2, Module 3 of the admin build plan) — read-only, routine
/// browsing (spec's own explicit carve-out: neither findAll nor findOne is
/// audited). No child name/PII is ever returned here — just `childId`; a
/// name lookup is Users & Children's job via its explicit reveal flow.
@Injectable()
export class AdminEventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventHistory: AdminEventHistoryService,
  ) {}

  async findAll(query: AdminEventSearchQueryDto): Promise<Paginated<AdminEventSummaryDto>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const where: Record<string, unknown> = { deletedAt: null };
    if (query.eventType) where.eventType = query.eventType;
    if (query.childId) where.childId = query.childId;
    if (query.inputSource) where.inputSource = query.inputSource;
    if (query.origin) where.origin = query.origin;
    if (query.confidenceOutcome) where.confidenceOutcome = query.confidenceOutcome;
    if (query.status) where.status = query.status;
    if (query.startFrom || query.startTo) {
      where.startDateTime = {
        ...(query.startFrom ? { gt: new Date(query.startFrom) } : {}),
        ...(query.startTo ? { lt: new Date(query.startTo) } : {}),
      };
    }

    if (query.accountId) {
      const childIds = await this.childIdsForAccount(query.accountId);
      if (query.childId) {
        // Both filters given — intersect rather than let accountId silently
        // override the more specific childId filter.
        if (!childIds.includes(query.childId)) {
          return { items: [], total: 0, page, pageSize };
        }
      } else if (childIds.length === 0) {
        return { items: [], total: 0, page, pageSize };
      } else {
        where.childId = { in: childIds };
      }
    }

    const [total, events] = await Promise.all([
      this.prisma.event.count({ where }),
      this.prisma.event.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      items: (events as EventRow[]).map((event) => this.toSummaryDto(event)),
      total,
      page,
      pageSize,
    };
  }

  /// Nests the provenance quartet, extraction confidence/reasons, a minimal
  /// sourceDocument projection, the derived isParentCorrected flag, and the
  /// full change history — one response, not a separate history endpoint
  /// (per the plan: "always wanted together for the full detail screen").
  async findOne(eventId: string): Promise<AdminEventDetailDto> {
    const event = await this.getEventOrThrow(eventId);

    let sourceDocument: { id: string; status: string } | null = null;
    if (event.sourceDocumentId) {
      const document = (await this.prisma.document.findUnique({ where: { id: event.sourceDocumentId } })) as DocumentRow | null;
      if (document) {
        sourceDocument = { id: document.id, status: document.status };
      }
    }

    const changeHistory = await this.eventHistory.findAllForEvent(eventId);

    return {
      ...this.toSummaryDto(event),
      createdBy: event.createdBy as CreatedByType,
      inputSource: event.inputSource as InputSourceType,
      origin: event.origin as OriginType,
      processingMethod: event.processingMethod as ProcessingMethodType,
      updatedBy: event.updatedBy as CreatedByType,
      extractionConfidence: event.extractionConfidence == null ? null : Number(event.extractionConfidence),
      confidenceReasons: (event.confidenceReasons as string[] | null) ?? null,
      sourceDocumentId: event.sourceDocumentId,
      sourceDocument,
      isParentCorrected: event.createdBy === CreatedByType.SYSTEM && event.updatedBy === CreatedByType.PARENT,
      changeHistory,
    };
  }

  /// Matches the codebase-wide convention: never distinguish "doesn't
  /// exist" from "exists but soft-deleted" — both 404 identically.
  private async getEventOrThrow(eventId: string): Promise<EventRow> {
    const event = (await this.prisma.event.findFirst({ where: { id: eventId, deletedAt: null } })) as EventRow | null;
    if (!event) throw new NotFoundException("Event not found.");
    return event;
  }

  /// Kept as its own thin method (mirrors AdminUsersService's
  /// childCountsByAccountId) rather than a Prisma nested-relation
  /// `where: { child: { accountId } }` — Event has no accountId column of
  /// its own (only via Child), and a two-step id lookup is both simpler to
  /// reason about and exercisable against FakePrismaService, which has no
  /// nested-relation `where` support.
  private async childIdsForAccount(accountId: string): Promise<string[]> {
    const children = (await this.prisma.child.findMany({ where: { accountId } })) as ChildRow[];
    return children.map((child) => child.id);
  }

  private toSummaryDto(event: EventRow): AdminEventSummaryDto {
    return {
      id: event.id,
      title: event.title,
      eventType: event.eventType as EventType,
      startDateTime: event.startDateTime,
      endDateTime: event.endDateTime,
      deadline: event.deadline,
      childId: event.childId,
      status: event.status as EventStatus,
      confidenceOutcome: (event.confidenceOutcome as ConfidenceOutcome | null) ?? null,
      createdAt: event.createdAt,
    };
  }
}
