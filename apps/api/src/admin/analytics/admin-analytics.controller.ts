import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiQuery, ApiTags } from "@nestjs/swagger";
import { AdminGuard } from "../guards/admin.guard";
import { AnalyticsService } from "../../analytics/analytics.service";
import {
  AggregateMetricsDto,
  AggregateMetricsResponseDto,
  EventsByGradeMetricsDto,
  UsagePerUserMetricsDto,
} from "../../analytics/dto/aggregate-metrics.dto";

/// Analytics (Phase 4, Module 7) — a thin wrapper over AnalyticsService, the
/// same "controller just calls the service" shape AdminController.
/// getDashboard() already uses for the pre-existing aggregate endpoint. No
/// new service needed: registrations/events-by-type reuse
/// `computeCurrentMetrics()`'s existing slices, trends reuses
/// `getAggregateMetrics(days)` as-is, and events-by-grade/usage-per-user
/// call this phase's two new AnalyticsService methods. Every route resolves
/// its own AdminGuard explicitly (never inherited), and none of these are
/// audited — routine, aggregate-only browsing (matching every other
/// read-only admin module's carve-out).
@ApiTags("admin")
@ApiBearerAuth()
@UseGuards(AdminGuard)
@Controller({ path: "admin/analytics", version: "1" })
export class AdminAnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  /// Reuses AggregateMetricsDto.accounts — the existing account-growth
  /// counts (total/active/deletedLast30Days) computeCurrentMetrics() already
  /// produces; no separate registrations-only DTO exists, so this returns
  /// the same overall metrics blob the Dashboard/Analytics screens already
  /// consume, keeping "registrations" as one slice of it rather than
  /// forking a parallel computation.
  @Get("registrations")
  @ApiOkResponse({ type: AggregateMetricsDto })
  getRegistrations(): Promise<AggregateMetricsDto> {
    return this.analyticsService.computeCurrentMetrics();
  }

  /// Reuses AggregateMetricsDto.eventsByType — same rationale as
  /// getRegistrations() above.
  @Get("events-by-type")
  @ApiOkResponse({ type: AggregateMetricsDto })
  getEventsByType(): Promise<AggregateMetricsDto> {
    return this.analyticsService.computeCurrentMetrics();
  }

  @Get("events-by-grade")
  @ApiOkResponse({ type: EventsByGradeMetricsDto })
  getEventsByGrade(): Promise<EventsByGradeMetricsDto> {
    return this.analyticsService.computeEventsByGradeMetrics();
  }

  @Get("usage-per-user")
  @ApiOkResponse({ type: UsagePerUserMetricsDto })
  getUsagePerUser(): Promise<UsagePerUserMetricsDto> {
    return this.analyticsService.computeUsagePerUserMetrics();
  }

  @Get("trends")
  @ApiQuery({ name: "days", required: false, type: Number, description: "How many days of snapshot history to include (default 30)." })
  @ApiOkResponse({ type: AggregateMetricsResponseDto })
  getTrends(@Query("days") days?: string): Promise<AggregateMetricsResponseDto> {
    return this.analyticsService.getAggregateMetrics(days ? Number(days) : undefined);
  }
}
