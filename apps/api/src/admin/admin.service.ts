import { Injectable } from "@nestjs/common";
import { AnalyticsService } from "../analytics/analytics.service";
import type { AggregateMetricsDto } from "../analytics/dto/aggregate-metrics.dto";

/// One-page aggregate admin dashboard (spec §45) — deliberately just a thin
/// wrapper over AnalyticsService.computeCurrentMetrics() rather than its own
/// separate set of queries, so "what the dashboard shows right now" and
/// "what gets snapshotted for trends" can never drift apart. Never surfaces
/// parent phone numbers, child names, or raw documents (spec §45) — enforced
/// structurally by only ever returning AggregateMetricsDto, which has no
/// field capable of carrying any of those.
@Injectable()
export class AdminService {
  constructor(private readonly analyticsService: AnalyticsService) {}

  async getDashboardMetrics(): Promise<AggregateMetricsDto> {
    return this.analyticsService.computeCurrentMetrics();
  }
}
