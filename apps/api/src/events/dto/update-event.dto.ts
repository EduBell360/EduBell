import { ApiPropertyOptional, OmitType, PartialType } from "@nestjs/swagger";
import { IsEnum, IsOptional } from "class-validator";
import { EventType } from "@edubell/shared-types";
import { CreateEventDto } from "./create-event.dto";

/// Extends CreateEventDto for every field except eventType. CreateEventDto's
/// @IsAcademicEventType() deliberately restricts to MANUAL_EVENT_CATEGORIES
/// (Business Rule 9 — a parent hand-typing a brand-new event shouldn't
/// invent an extraction-only category like HOMEWORK/HOLIDAY/PTM), but that
/// restriction must NOT apply to editing an *existing* event: Business Rule
/// 6 says parents can edit system-generated events, and an AI-created event
/// legitimately uses the full EventType set — rejecting a PATCH that keeps
/// (or changes to) e.g. HOMEWORK would make Part 23's review-edit flow
/// impossible for exactly the events it exists to handle.
export class UpdateEventDto extends PartialType(OmitType(CreateEventDto, ["eventType"] as const)) {
  @ApiPropertyOptional({ enum: EventType })
  @IsOptional()
  @IsEnum(EventType)
  eventType?: EventType;
}
