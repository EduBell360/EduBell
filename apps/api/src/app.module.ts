import { Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { APP_GUARD } from "@nestjs/core";

import { AppConfigModule } from "./config/app-config.module";
import { AppConfigService } from "./config/app-config.service";
import { DatabaseModule } from "./database/prisma.module";
import { ProvidersModule } from "./providers/providers.module";
import { RequestContextInterceptor } from "./common/interceptors/request-context.interceptor";

import { AuthModule } from "./auth/auth.module";
import { ParentsModule } from "./parents/parents.module";
import { ChildrenModule } from "./children/children.module";
import { SchoolsModule } from "./schools/schools.module";
import { DocumentsModule } from "./documents/documents.module";
import { EventsModule } from "./events/events.module";
import { EventHistoryModule } from "./event-history/event-history.module";
import { NotificationsModule } from "./notifications/notifications.module";
import { PreferencesModule } from "./preferences/preferences.module";
import { AdminModule } from "./admin/admin.module";
import { AnalyticsModule } from "./analytics/analytics.module";

@Module({
  imports: [
    AppConfigModule,
    DatabaseModule,
    ProvidersModule,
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
    NotificationsModule,
    PreferencesModule,
    AdminModule,
    AnalyticsModule,
  ],
  providers: [
    { provide: APP_INTERCEPTOR, useClass: RequestContextInterceptor },
    // Global rate limiting (spec §52). Real per-route overrides (e.g. tighter
    // limits on /auth/otp/*) are tuned in Part 30's hardening pass.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
