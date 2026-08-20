import * as path from "node:path";
import * as dotenv from "dotenv";
// Load the monorepo-root .env regardless of whether this runs via `nest
// start` (cwd = apps/api, __dirname = apps/api/src) or the built
// `node dist/main.js` (__dirname = apps/api/dist) — both are 3 levels
// below the repo root, so the resolved path is the same either way.
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { configureApp, setupSwagger } from "./bootstrap";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  configureApp(app);
  setupSwagger(app);

  const port = process.env.API_PORT ?? 3000;
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`EduBell API listening on http://localhost:${port}/api/v1`);
  // eslint-disable-next-line no-console
  console.log(`Swagger docs at http://localhost:${port}/api/docs`);
}

bootstrap();
