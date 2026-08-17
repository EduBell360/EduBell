import { Injectable, NotImplementedException } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";
import type { CreateEventDto } from "./dto/create-event.dto";
import type { UpdateEventDto } from "./dto/update-event.dto";

/// Part 1: wiring only. Real implementation (Part 9) sets provenance fields
/// itself — createdBy=PARENT, inputSource=MANUAL_ENTRY, processingMethod=MANUAL
/// for this path (spec §17, §36) — a parent never sets these directly
/// (Business Rule 12), and every update is recorded via EventChangeHistoryService
/// (Part 10, Business Rule 7).
@Injectable()
export class EventsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAllForAccount(_accountId: string) {
    throw new NotImplementedException("Event listing lands in Part 9.");
  }

  async create(_accountId: string, _dto: CreateEventDto) {
    throw new NotImplementedException("Manual event creation lands in Part 9.");
  }

  async update(_accountId: string, _eventId: string, _dto: UpdateEventDto) {
    throw new NotImplementedException("Event update lands in Part 9.");
  }

  async remove(_accountId: string, _eventId: string) {
    throw new NotImplementedException("Event deletion lands in Part 9.");
  }
}
