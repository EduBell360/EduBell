import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../database/prisma.service";
import type { EventHistoryEntryDto } from "../../event-history/dto/event-history-entry.dto";

interface HistoryRow {
  id: string;
  eventId: string;
  changedBy: string;
  changeType: string;
  fieldName: string | null;
  oldValue: string | null;
  newValue: string | null;
  changedAt: Date;
}

/// Unscoped sibling of the parent-facing EventHistoryService (Phase 2,
/// Module 3) — that service's `findAllForEvent(accountId, eventId)` 404s
/// cross-account by design (Business Rule 14); this admin version takes
/// only `eventId` since an admin is entitled to read any event's history
/// regardless of which account owns it. Reuses EventHistoryService's
/// existing EventHistoryEntryDto shape rather than inventing a parallel
/// one — only the query/scoping differs, not the response shape.
///
/// Deliberately does NOT 404 for a soft-deleted event's history — only for
/// an eventId that doesn't exist at all — since an admin reviewing history
/// for a since-deleted event is a legitimate, common case (unlike
/// AdminEventsService.findOne, which does 404 on soft-deleted events to
/// match the codebase-wide "unknown or soft-deleted = 404" convention for
/// full detail views).
@Injectable()
export class AdminEventHistoryService {
  constructor(private readonly prisma: PrismaService) {}

  async findAllForEvent(eventId: string): Promise<EventHistoryEntryDto[]> {
    const event = await this.prisma.event.findUnique({ where: { id: eventId } });
    if (!event) {
      throw new NotFoundException("Event not found.");
    }

    const rows = await this.prisma.eventChangeHistory.findMany({
      where: { eventId },
      orderBy: { changedAt: "desc" },
    });

    return rows.map((row) => this.toDto(row));
  }

  private toDto(row: HistoryRow): EventHistoryEntryDto {
    return {
      id: row.id,
      eventId: row.eventId,
      changedBy: row.changedBy as EventHistoryEntryDto["changedBy"],
      changeType: row.changeType as EventHistoryEntryDto["changeType"],
      fieldName: row.fieldName,
      oldValue: row.oldValue,
      newValue: row.newValue,
      changedAt: row.changedAt,
    };
  }
}
