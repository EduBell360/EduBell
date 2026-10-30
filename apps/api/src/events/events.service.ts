import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { ChangeType, CreatedByType, DocumentStatus } from "@edubell/shared-types";
import { PrismaService } from "../database/prisma.service";
import { EventHistoryService } from "../event-history/event-history.service";
import type { CreateEventDto } from "./dto/create-event.dto";
import type { UpdateEventDto } from "./dto/update-event.dto";
import type { EventResponseDto } from "./dto/event-response.dto";

interface EventRow {
  id: string;
  accountId: string;
  childId: string | null;
  title: string;
  eventType: string;
  startDateTime: Date | null;
  endDateTime: Date | null;
  deadline: Date | null;
  description: string | null;
  location: string | null;
  sourceDocumentId: string | null;
  // Prisma returns a Decimal instance for this field; kept as `unknown` here
  // rather than pulled in as a hard dependency on @prisma/client's Decimal
  // type, and converted to a plain number only where a response DTO needs it.
  extractionConfidence: unknown;
  confidenceOutcome: string | null;
  createdBy: string;
  inputSource: string;
  origin: string;
  processingMethod: string;
  updatedBy: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}

/// Backs the "Add Academic Event" manual path (spec §4, §17, §36). Sets the
/// full provenance quartet itself — a parent never sets createdBy/inputSource/
/// origin/processingMethod directly (Business Rule 12) — and records every
/// mutation via EventHistoryService (Business Rule 7). AI/document-derived
/// events (Part 20+) go through a different creation path with different
/// provenance, but land in the same table and are edited via this same
/// update()/remove() — which is why updatedBy always flips to PARENT here
/// regardless of who originally created the event.
const DIFFABLE_FIELDS = ["title", "eventType", "startDateTime", "endDateTime", "deadline", "description", "location"] as const;

/// IST calendar-day key ("2026-10-26"), not a straight `< new Date()`
/// instant comparison — an event scheduled for earlier today is still
/// editable for the rest of the day, matching the mobile app's own
/// "upcoming" definition (monthly.tsx's startOfDay-based filter). IST
/// specifically, not server-local time, since this app is India-only (same
/// precedent as weekly-summary-builder.ts's Intl.DateTimeFormat).
const IST_DAY_KEY_FORMAT = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });

function isPastCalendarDay(date: Date | null, now: Date): boolean {
  return date !== null && IST_DAY_KEY_FORMAT.format(date) < IST_DAY_KEY_FORMAT.format(now);
}

@Injectable()
export class EventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventHistory: EventHistoryService,
  ) {}

  /// sourceDocumentId (Part 23: Review Extracted Events) always combines
  /// with the accountId scope below, so passing another account's document
  /// id can never leak events — it just matches nothing.
  ///
  /// Scoped by accountId directly (not childId-in-this-account) since an
  /// AI-extracted candidate the child-matcher couldn't confidently assign
  /// has childId: null — filtering by childId membership would silently
  /// exclude exactly the events the Review Extracted Events screen most
  /// needs to show.
  ///
  /// PENDING_REVIEW events (every AI-extracted candidate, until a parent
  /// confirms it — BusinessRulesService) are excluded from the general
  /// listing (no sourceDocumentId): a candidate isn't a real event yet and
  /// must never show up on the calendar/list screen before review. Passing
  /// sourceDocumentId is exactly the Review Extracted Events screen's own
  /// call — that's the one place PENDING_REVIEW events need to be visible.
  async findAllForAccount(accountId: string, sourceDocumentId?: string): Promise<EventResponseDto[]> {
    const events = await this.prisma.event.findMany({
      where: {
        accountId,
        deletedAt: null,
        ...(sourceDocumentId ? { sourceDocumentId } : { status: { not: "PENDING_REVIEW" } }),
      },
    });
    return events.map((e) => this.toResponseDto(e)).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async findOneForAccount(accountId: string, eventId: string): Promise<EventResponseDto> {
    const event = await this.findOwned(accountId, eventId);
    return this.toResponseDto(event);
  }

  async create(accountId: string, dto: CreateEventDto): Promise<EventResponseDto> {
    await this.assertChildOwnedByAccount(accountId, dto.childId);

    const event = await this.prisma.event.create({
      data: {
        accountId,
        childId: dto.childId,
        title: dto.title,
        eventType: dto.eventType,
        startDateTime: dto.startDateTime ? new Date(dto.startDateTime) : null,
        endDateTime: dto.endDateTime ? new Date(dto.endDateTime) : null,
        deadline: dto.deadline ? new Date(dto.deadline) : null,
        description: dto.description ?? null,
        location: dto.location ?? null,
        sourceDocumentId: null,
        sourcePageNumber: null,
        extractionConfidence: null,
        confidenceOutcome: null,
        // confidenceReasons intentionally omitted (not set) rather than
        // passed as `null` — it's an optional Json column with no default,
        // and Prisma's Json-field typing distinguishes "not provided" from
        // an explicit JSON null.
        // Provenance quartet — deterministic for this manual path, never
        // taken from the client (Business Rule 12).
        createdBy: "PARENT",
        inputSource: "MANUAL_ENTRY",
        origin: "PARENT",
        processingMethod: "MANUAL",
        updatedBy: "PARENT",
        status: "ACTIVE",
        deletedAt: null,
      },
    });

    await this.eventHistory.record(event.id, CreatedByType.PARENT, ChangeType.CREATE, []);
    return this.toResponseDto(event);
  }

  async update(accountId: string, eventId: string, dto: UpdateEventDto): Promise<EventResponseDto> {
    const existing = await this.findOwned(accountId, eventId);

    // Business rule (explicit product decision): a past event can only be
    // deleted, never edited — remove() has no equivalent guard. Exempts
    // PENDING_REVIEW candidates (Part 23): those aren't real events yet, and
    // review.tsx reuses this same update() to let a parent correct a
    // wrong/garbled OCR-extracted date before confirming — blocking that
    // would leave no way to fix a candidate whose extracted date happens to
    // land in the past.
    if (existing.status !== "PENDING_REVIEW" && isPastCalendarDay(existing.startDateTime ?? existing.deadline, new Date())) {
      throw new BadRequestException("Past events can't be edited — delete it instead.");
    }

    // Reassigning to a different child is a distinct, auditable change
    // (ChangeType.CHILD_REASSIGN) — the new child must belong to the same
    // account (never move an event into someone else's child, and never
    // out of the account entirely).
    if (dto.childId !== undefined && dto.childId !== existing.childId) {
      await this.assertChildOwnedByAccount(accountId, dto.childId);
      await this.eventHistory.record(eventId, CreatedByType.PARENT, ChangeType.CHILD_REASSIGN, [
        { fieldName: "childId", oldValue: existing.childId, newValue: dto.childId },
      ]);
    }

    const data: Record<string, unknown> = { updatedBy: "PARENT" };
    if (dto.childId !== undefined) data.childId = dto.childId;
    if (dto.startDateTime !== undefined) data.startDateTime = dto.startDateTime ? new Date(dto.startDateTime) : null;
    if (dto.endDateTime !== undefined) data.endDateTime = dto.endDateTime ? new Date(dto.endDateTime) : null;
    if (dto.deadline !== undefined) data.deadline = dto.deadline ? new Date(dto.deadline) : null;
    for (const field of ["title", "eventType", "description", "location"] as const) {
      if (dto[field] !== undefined) data[field] = dto[field];
    }

    const updated = await this.prisma.event.update({ where: { id: existing.id }, data });

    const fieldChanges = this.diffFields(existing, updated);
    if (fieldChanges.length > 0) {
      await this.eventHistory.record(eventId, CreatedByType.PARENT, ChangeType.UPDATE, fieldChanges);
    }

    return this.toResponseDto(updated);
  }

  /// Soft delete only (status=DELETED + deletedAt) — matches the pattern
  /// used for Child/Document/Account so a document's or child's full event
  /// history remains reconstructable even after an individual event is
  /// "deleted" by its parent.
  async remove(accountId: string, eventId: string): Promise<void> {
    const existing = await this.findOwned(accountId, eventId);
    await this.prisma.event.update({
      where: { id: existing.id },
      data: { status: "DELETED", deletedAt: new Date(), updatedBy: "PARENT" },
    });
    await this.eventHistory.record(eventId, CreatedByType.PARENT, ChangeType.DELETE, []);
    // A removed candidate can no longer block its source document's review
    // (Part 23) — if it was the last one pending, the document is done.
    await this.maybeCompleteDocumentReview(existing.sourceDocumentId);
  }

  /// Part 23 (Review Extracted Events, spec §33): "Parent confirmation makes
  /// the event authoritative." Every AI-extracted candidate is created as
  /// PENDING_REVIEW (BusinessRulesService) regardless of how confident the
  /// original extraction was — this is the one place that ever promotes it
  /// to ACTIVE, i.e. a real event anywhere outside this review screen.
  /// Idempotent (confirming an already-ACTIVE event is a harmless no-op) so
  /// the mobile screen never has to track whether it already called this.
  /// Editing is a separate action (plain update()); a parent can edit
  /// fields and confirm in either order, or confirm without editing at all
  /// if the extraction already looked right.
  async confirmReview(accountId: string, eventId: string): Promise<EventResponseDto> {
    const existing = await this.findOwned(accountId, eventId);

    if (existing.status === "PENDING_REVIEW") {
      await this.prisma.event.update({
        where: { id: existing.id },
        data: { status: "ACTIVE", updatedBy: "PARENT" },
      });
      await this.eventHistory.record(eventId, CreatedByType.PARENT, ChangeType.UPDATE, [
        { fieldName: "status", oldValue: "PENDING_REVIEW", newValue: "ACTIVE" },
      ]);
      await this.maybeCompleteDocumentReview(existing.sourceDocumentId);
    }

    const confirmed = await this.prisma.event.findUnique({ where: { id: eventId } });
    return this.toResponseDto(confirmed!);
  }

  /// A source Document sits in REVIEW_REQUIRED (Part 21) while it has any
  /// PENDING_REVIEW candidate events. Once the last one is confirmed
  /// (-> ACTIVE) or removed (-> DELETED), the document itself is done —
  /// this is the one place that transition happens, so
  /// confirmReview()/remove() never have to know about Document at all
  /// beyond calling this.
  private async maybeCompleteDocumentReview(sourceDocumentId: string | null): Promise<void> {
    if (!sourceDocumentId) return;
    const document = await this.prisma.document.findUnique({ where: { id: sourceDocumentId } });
    if (!document || document.status !== DocumentStatus.REVIEW_REQUIRED) return;

    const stillPending = await this.prisma.event.count({
      where: { sourceDocumentId, status: "PENDING_REVIEW" },
    });
    if (stillPending === 0) {
      await this.prisma.document.update({ where: { id: sourceDocumentId }, data: { status: DocumentStatus.COMPLETED, rejectionReason: null } });
    }
  }

  private diffFields(before: EventRow, after: EventRow): Array<{ fieldName: string; oldValue: string | null; newValue: string | null }> {
    const changes: Array<{ fieldName: string; oldValue: string | null; newValue: string | null }> = [];
    for (const field of DIFFABLE_FIELDS) {
      const oldValue = this.serialize(before[field as keyof EventRow]);
      const newValue = this.serialize(after[field as keyof EventRow]);
      if (oldValue !== newValue) {
        changes.push({ fieldName: field, oldValue, newValue });
      }
    }
    return changes;
  }

  private serialize(value: unknown): string | null {
    if (value === null || value === undefined) return null;
    if (value instanceof Date) return value.toISOString();
    return String(value);
  }

  private async findOwned(accountId: string, eventId: string): Promise<EventRow> {
    const event = await this.prisma.event.findUnique({ where: { id: eventId } });
    if (!event || event.deletedAt || event.accountId !== accountId) {
      throw new NotFoundException("Event not found.");
    }
    return event;
  }

  private async assertChildOwnedByAccount(accountId: string, childId: string): Promise<void> {
    const child = await this.prisma.child.findUnique({ where: { id: childId } });
    if (!child || child.accountId !== accountId || child.deletedAt) {
      throw new NotFoundException("childId does not reference a child you own.");
    }
  }

  private toResponseDto(event: EventRow): EventResponseDto {
    return {
      id: event.id,
      childId: event.childId,
      title: event.title,
      eventType: event.eventType as EventResponseDto["eventType"],
      startDateTime: event.startDateTime,
      endDateTime: event.endDateTime,
      deadline: event.deadline,
      description: event.description,
      location: event.location,
      sourceDocumentId: event.sourceDocumentId,
      extractionConfidence: event.extractionConfidence == null ? null : Number(event.extractionConfidence),
      confidenceOutcome: event.confidenceOutcome as EventResponseDto["confidenceOutcome"],
      createdBy: event.createdBy as EventResponseDto["createdBy"],
      inputSource: event.inputSource as EventResponseDto["inputSource"],
      origin: event.origin as EventResponseDto["origin"],
      processingMethod: event.processingMethod as EventResponseDto["processingMethod"],
      updatedBy: event.updatedBy as EventResponseDto["updatedBy"],
      status: event.status as EventResponseDto["status"],
      createdAt: event.createdAt,
      updatedAt: event.updatedAt,
    };
  }
}
