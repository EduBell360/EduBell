import { Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { ScheduleModule } from "@nestjs/schedule";
import { APP_GUARD } from "@nestjs/core";

import { AppConfigModule } from "./config/app-config.module";
import { AppConfigService } from "./config/app-config.service";
import { DatabaseModule } from "./database/prisma.module";
import { ProvidersModule } from "./providers/providers.module";
import { RequestContextInterceptor } from "./common/interceptors/request-context.interceptor";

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
import { AnalyticsModule } from "./analytics/analytics.module";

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
    AnalyticsModule,
  ],
  providers: [
    { provide: APP_INTERCEPTOR, useClass: RequestContextInterceptor },
    // Global rate limiting (spec §52). Real per-route overrides (e.g. tighter
    // limits on /auth/otp/*) are tuned in Part 30's hardening pass.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    // Secure by default: every route requires a valid session unless marked
    // @Public() (spec §48/§51 — never expose an endpoint without deciding
    // its auth requirement explicitly). AuthModule provides JwtAuthGuard's
    // own dependencies (AuthTokenService, PrismaService via the global
    // DatabaseModule).
    { provide: APP_GUARD, useClass: JwtAuthGuard },
  ],
})
export class AppModule {}
