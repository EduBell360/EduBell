import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { AdminGuard } from "../guards/admin.guard";
import { PaginatedDto, type Paginated } from "../dto/pagination.dto";
import { AdminNotificationsService } from "./admin-notifications.service";
import {
  AdminNotificationJobSearchQueryDto,
  AdminNotificationJobSummaryDto,
  AdminNotificationMetricsDto,
  AdminNotificationPreferenceAggregateDto,
  AdminNotificationQueryDto,
} from "./dto/admin-notifications.dto";

/// Notifications (Phase 4, Module 6). Every route resolves its own
/// AdminGuard explicitly (never inherited) per the plan's module layout
/// convention. Entirely read-only — no route here is audited (routine
/// browsing, matching Events'/AI Quality's own carve-out).
@ApiTags("admin")
@ApiBearerAuth()
@UseGuards(AdminGuard)
@Controller({ path: "admin/notifications", version: "1" })
export class AdminNotificationsController {
  constructor(private readonly adminNotificationsService: AdminNotificationsService) {}

  @Get("metrics")
  @ApiOkResponse({ type: AdminNotificationMetricsDto })
  getMetrics(@Query() query: AdminNotificationQueryDto): Promise<AdminNotificationMetricsDto> {
    return this.adminNotificationsService.getMetrics(query);
  }

  @Get("jobs")
  @ApiOkResponse({ type: PaginatedDto(AdminNotificationJobSummaryDto) })
  findJobs(@Query() query: AdminNotificationJobSearchQueryDto): Promise<Paginated<AdminNotificationJobSummaryDto>> {
    return this.adminNotificationsService.findJobs(query);
  }

  @Get("preferences/aggregate")
  @ApiOkResponse({ type: AdminNotificationPreferenceAggregateDto })
  getPreferenceAggregate(): Promise<AdminNotificationPreferenceAggregateDto> {
    return this.adminNotificationsService.getPreferenceAggregate();
  }
}
