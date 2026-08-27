import { Module } from "@nestjs/common";
import { AdminGuard } from "../guards/admin.guard";
import { AnalyticsModule } from "../../analytics/analytics.module";
import { AdminAnalyticsController } from "./admin-analytics.controller";

/// Analytics (Phase 4, Module 7) — thin wrapper module; no new service, just
/// a controller over the existing AnalyticsModule's exported AnalyticsService.
@Module({
  imports: [AnalyticsModule],
  controllers: [AdminAnalyticsController],
  // AdminGuard provided fresh (see every other admin submodule's identical
  // comment — it isn't exported by AdminModule and only needs the global
  // AppConfigService).
  providers: [AdminGuard],
})
export class AdminAnalyticsModule {}
