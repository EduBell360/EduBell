import { Injectable, NotImplementedException } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";
import type { ChangeType, CreatedByType } from "@edubell/shared-types";

/// Part 1: wiring only. Real implementation (Part 10) is append-only — never
/// updated or deleted (spec §37) — and hooked into EventsService.update so no
/// code path can change an event without recording history.
@Injectable()
export class EventHistoryService {
  constructor(private readonly prisma: PrismaService) {}

  async findAllForEvent(_accountId: string, _eventId: string) {
    throw new NotImplementedException("Event history read lands in Part 10.");
  }

  async record(
    _eventId: string,
    _changedBy: CreatedByType,
    _changeType: ChangeType,
    _fieldChanges: Array<{ fieldName: string; oldValue: string | null; newValue: string | null }>,
  ) {
    throw new NotImplementedException("Event history write lands in Part 10.");
  }
}
