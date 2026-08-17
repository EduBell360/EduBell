import { Controller, Get } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { AnalyticsService } from "./analytics.service";

/// Admin-only in the real implementation (Part 29/30) — separately authorized
/// from parent auth (spec §48).
@ApiTags("analytics")
@Controller({ path: "analytics", version: "1" })
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get("aggregate")
  getAggregateMetrics() {
    return this.analyticsService.getAggregateMetrics();
  }
}
