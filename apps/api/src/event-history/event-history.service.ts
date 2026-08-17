import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";
import type { ChangeType, CreatedByType } from "@edubell/shared-types";
import type { EventHistoryEntryDto } from "./dto/event-history-entry.dto";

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

/// Append-only audit trail (spec §37, Business Rule 7) — every method that
/// mutates an Event (EventsService.create/update/remove) calls `record()`
/// exactly once per logical change, so no code path can alter an event
/// without leaving a trace. Rows are never updated or deleted here.
@Injectable()
export class EventHistoryService {
  constructor(private readonly prisma: PrismaService) {}

  async findAllForEvent(accountId: string, eventId: string): Promise<EventHistoryEntryDto[]> {
    await this.assertEventOwnedByAccount(accountId, eventId);

    const rows = await this.prisma.eventChangeHistory.findMany({
      where: { eventId },
      orderBy: { changedAt: "desc" },
    });
    return rows.map((r) => this.toDto(r));
  }

  /// `fieldChanges` empty means a whole-record event (CREATE/DELETE) rather
  /// than a field-level diff — one row is still written, with
  /// fieldName/oldValue/newValue all null, so "an event was created/deleted
  /// by X at time T" is itself part of the trail.
  async record(
    eventId: string,
    changedBy: CreatedByType,
    changeType: ChangeType,
    fieldChanges: Array<{ fieldName: string; oldValue: string | null; newValue: string | null }>,
  ): Promise<void> {
    const entries = fieldChanges.length > 0 ? fieldChanges : [{ fieldName: null, oldValue: null, newValue: null }];
    for (const change of entries) {
      await this.prisma.eventChangeHistory.create({
        data: {
          eventId,
          changedBy,
          changeType,
          fieldName: change.fieldName,
          oldValue: change.oldValue,
          newValue: change.newValue,
        },
      });
    }
  }

  private async assertEventOwnedByAccount(accountId: string, eventId: string): Promise<void> {
    const event = await this.prisma.event.findUnique({ where: { id: eventId } });
    if (!event) {
      throw new NotFoundException("Event not found.");
    }
    const child = await this.prisma.child.findUnique({ where: { id: event.childId } });
    if (!child || child.accountId !== accountId) {
      throw new NotFoundException("Event not found.");
    }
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
