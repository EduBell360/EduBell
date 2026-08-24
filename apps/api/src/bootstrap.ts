import { ValidationPipe, VersioningType, type INestApplication } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import helmet from "helmet";
import { AppConfigService } from "./config/app-config.service";
import { HttpExceptionFilter } from "./common/filters/http-exception.filter";

/// Every global concern a NestJS `INestApplication` needs before it's safe
/// to receive traffic — extracted from main.ts (Part 30 hardening pass) so
/// the e2e test harness (`test/utils/test-app.ts`) boots an app with the
/// exact same security posture as production, rather than a hand-copied
/// approximation that could quietly drift out of sync.
export function configureApp(app: INestApplication): void {
  app.use(helmet());

  // CORS_ALLOWED_ORIGINS unset (dev only — enforced at the schema level,
  // see env.schema.ts's superRefine) reflects any origin, matching Expo
  // Go's/the admin SPA's unpredictable local dev origins. Production must
  // name its real origins explicitly — never a wildcard reflection.
  const config = app.get(AppConfigService);
  const allowedOrigins = config.get("CORS_ALLOWED_ORIGINS");
  app.enableCors(allowedOrigins ? { origin: allowedOrigins.split(",").map((origin) => origin.trim()) } : {});

  // Global "/api" prefix + "/v1" versioning => routes resolve as /api/v1/<module>.
  app.setGlobalPrefix("api");
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: "1" });

  // DTOs are the only shape that ever crosses the HTTP boundary — reject any
  // unexpected field rather than silently dropping or accepting it (spec §51).
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Never leak stack traces / internal error detail to clients (spec §52).
  app.useGlobalFilters(new HttpExceptionFilter());
}

export function setupSwagger(app: INestApplication): void {
  const swaggerConfig = new DocumentBuilder()
    .setTitle("EduBell API")
    .setDescription("Parent Academic Event Assistant — API v1")
    .setVersion("0.1.0")
    .addBearerAuth()
    .build();
  const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup("api/docs", app, swaggerDocument);
}
