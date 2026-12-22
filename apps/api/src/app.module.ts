import { Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { ThrottlerModule } from "@nestjs/throttler";
import { ScheduleModule } from "@nestjs/schedule";
import { APP_GUARD } from "@nestjs/core";

import { AppConfigModule } from "./config/app-config.module";
import { AppConfigService } from "./config/app-config.service";
import { DatabaseModule } from "./database/prisma.module";
import { ProvidersModule } from "./providers/providers.module";
import { RequestContextInterceptor } from "./common/interceptors/request-context.interceptor";
import { AuditedThrottlerGuard } from "./common/guards/audited-throttler.guard";
import { AuditLogModule } from "./audit/audit-log.module";

import { AuthModule } from "./auth/auth.module";
import { JwtAuthGuard } from "./auth/guards/jwt-auth.guard";
import { ParentsModule } from "./parents/parents.module";
import { ChildrenModule } from "./children/children.module";
import { SchoolsModule } from "./schools/schools.module";
import { DocumentsModule } from "./documents/documents.module";
import { EventsModule } from "./events/events.module";
import { EventHistoryModule } from "./event-history/event-history.module";
import { BusinessRulesModule } from "./business-rules/business-rules.module";
import { NotificationsModule } from "./notifications/notifications.module";
import { PreferencesModule } from "./preferences/preferences.module";
import { ConsentModule } from "./consent/consent.module";
import { AdminModule } from "./admin/admin.module";
import { AdminUsersModule } from "./admin/users/admin-users.module";
import { AdminAuditModule } from "./admin/audit/admin-audit.module";
import { AdminEventsModule } from "./admin/events/admin-events.module";
import { AdminDocumentsModule } from "./admin/documents/admin-documents.module";
import { AdminAiQualityModule } from "./admin/ai-quality/admin-ai-quality.module";
import { AdminNotificationsModule } from "./admin/notifications/admin-notifications.module";
import { AdminAnalyticsModule } from "./admin/analytics/admin-analytics.module";
import { AnalyticsModule } from "./analytics/analytics.module";
import { AdminTrustSafetyModule } from "./admin/trust-safety/admin-trust-safety.module";
import { AdminConfigModule } from "./admin/config/admin-config.module";
import { SupportModule } from "./support/support.module";
import { InternalQueueModule } from "./internal-queue/internal-queue.module";
import { UploadsModule } from "./uploads/uploads.module";
import { FamilyItemsModule } from "./family-items/family-items.module";

@Module({
  imports: [
    AppConfigModule,
    DatabaseModule,
    ProvidersModule,
    // Backs NotificationsService's dynamically-registered cron jobs (Parts
    // 26/27) — dynamic (SchedulerRegistry.addCronJob) rather than the
    // @Cron() decorator, since the cron expressions are env-configurable.
    ScheduleModule.forRoot(),
    ThrottlerModule.forRootAsync({
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => [
        {
          ttl: config.get("RATE_LIMIT_TTL") * 1000,
          limit: config.get("RATE_LIMIT_MAX"),
        },
      ],
    }),
    // AuditLogModule isn't global — imported here so AuditedThrottlerGuard
    // (below, the APP_GUARD) can resolve AuditLogService via normal Nest DI.
    AuditLogModule,

    AuthModule,
    ParentsModule,
    ChildrenModule,
    SchoolsModule,
    DocumentsModule,
    EventsModule,
    EventHistoryModule,
    BusinessRulesModule,
    NotificationsModule,
    PreferencesModule,
    ConsentModule,
    AdminModule,
    AdminUsersModule,
    AdminAuditModule,
    AdminEventsModule,
    AdminDocumentsModule,
    AdminAiQualityModule,
    AdminNotificationsModule,
    AdminAnalyticsModule,
    AnalyticsModule,
    AdminTrustSafetyModule,
    AdminConfigModule,
    SupportModule,
    InternalQueueModule,
    UploadsModule,
    FamilyItemsModule,
  ],
  providers: [
    { provide: APP_INTERCEPTOR, useClass: RequestContextInterceptor },
    // Global rate limiting (spec §52). Real per-route overrides (e.g. tighter
    // limits on /auth/otp/*) are tuned in Part 30's hardening pass.
    // AuditedThrottlerGuard (Module 8, Trust & Safety) is a drop-in subclass
    // of ThrottlerGuard that only adds a RATE_LIMIT_EXCEEDED audit row when a
    // limit is actually tripped — throttling behavior itself is unchanged.
    { provide: APP_GUARD, useClass: AuditedThrottlerGuard },
    // Secure by default: every route requires a valid session unless marked
    // @Public() (spec §48/§51 — never expose an endpoint without deciding
    // its auth requirement explicitly). AuthModule provides JwtAuthGuard's
    // own dependencies (AuthTokenService, PrismaService via the global
    // DatabaseModule).
    { provide: APP_GUARD, useClass: JwtAuthGuard },
  ],
})
export class AppModule {}
