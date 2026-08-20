import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiQuery, ApiTags } from "@nestjs/swagger";
import { AdminGuard } from "../admin/guards/admin.guard";
import { AnalyticsService } from "./analytics.service";
import { AggregateMetricsResponseDto } from "./dto/aggregate-metrics.dto";

/// Admin-only (spec §48, Decision D9) — separately authorized from parent
/// auth via AdminGuard, layered on top of the global JwtAuthGuard (so a
/// caller still needs a valid session AND an allow-listed email). Reads
/// only aggregated/de-identified metrics (spec §44-45) — never raw
/// child/parent PII.
@ApiTags("analytics")
@ApiBearerAuth()
@UseGuards(AdminGuard)
@Controller({ path: "analytics", version: "1" })
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get("aggregate")
  @ApiQuery({ name: "days", required: false, type: Number, description: "How many days of snapshot history to include (default 30)." })
  @ApiOkResponse({ type: AggregateMetricsResponseDto })
  getAggregateMetrics(@Query("days") days?: string): Promise<AggregateMetricsResponseDto> {
    return this.analyticsService.getAggregateMetrics(days ? Number(days) : undefined);
  }
}
