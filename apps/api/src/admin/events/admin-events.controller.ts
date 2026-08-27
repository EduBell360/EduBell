import { Controller, Get, Param, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { AdminGuard } from "../guards/admin.guard";
import { PaginatedDto, type Paginated } from "../dto/pagination.dto";
import { AdminEventsService } from "./admin-events.service";
import { AdminEventDetailDto, AdminEventSearchQueryDto, AdminEventSummaryDto } from "./dto/admin-event.dto";

/// Events (Phase 2, Module 3). Every route resolves its own AdminGuard
/// explicitly (never inherited) per the plan's module layout convention.
/// Neither route is audited — routine browsing, per the plan's explicit
/// carve-out.
@ApiTags("admin")
@ApiBearerAuth()
@UseGuards(AdminGuard)
@Controller({ path: "admin/events", version: "1" })
export class AdminEventsController {
  constructor(private readonly adminEventsService: AdminEventsService) {}

  @Get()
  @ApiOkResponse({ type: PaginatedDto(AdminEventSummaryDto) })
  findAll(@Query() query: AdminEventSearchQueryDto): Promise<Paginated<AdminEventSummaryDto>> {
    return this.adminEventsService.findAll(query);
  }

  @Get(":eventId")
  @ApiOkResponse({ type: AdminEventDetailDto })
  findOne(@Param("eventId") eventId: string): Promise<AdminEventDetailDto> {
    return this.adminEventsService.findOne(eventId);
  }
}
