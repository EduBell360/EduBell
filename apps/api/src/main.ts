import * as path from "node:path";
import * as dotenv from "dotenv";
// Load the monorepo-root .env regardless of whether this runs via `nest
// start` (cwd = apps/api, __dirname = apps/api/src) or the built
// `node dist/main.js` (__dirname = apps/api/dist) — both are 3 levels
// below the repo root, so the resolved path is the same either way.
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { VersioningType, ValidationPipe } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import helmet from "helmet";
import { AppModule } from "./app.module";
import { HttpExceptionFilter } from "./common/filters/http-exception.filter";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.use(helmet());
  app.enableCors();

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

  const swaggerConfig = new DocumentBuilder()
    .setTitle("EduBell API")
    .setDescription("Parent Academic Event Assistant — API v1")
    .setVersion("0.1.0")
    .addBearerAuth()
    .build();
  const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup("api/docs", app, swaggerDocument);

  const port = process.env.API_PORT ?? 3000;
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`EduBell API listening on http://localhost:${port}/api/v1`);
  // eslint-disable-next-line no-console
  console.log(`Swagger docs at http://localhost:${port}/api/docs`);
}

bootstrap();
