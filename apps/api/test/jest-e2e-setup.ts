import * as path from "node:path";
import * as dotenv from "dotenv";

// Loaded via jest-e2e.json's `setupFiles`, before any test file's imports
// run — mirrors main.ts's own repo-root .env resolution (three levels
// below the repo root either way), so e2e tests see the same DATABASE_URL/
// provider config a real `pnpm --filter api start:dev` would, no separate
// config file to keep in sync. Real Postgres (docker compose) is required
// (spec §61's "integration tests"/"database tests"/"critical end-to-end
// tests" — these are genuine HTTP round trips, not FakePrismaService
// stand-ins), but every provider stays mock/local/console so no live
// vendor network call ever happens.
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

process.env.AI_PROVIDER = "null"; // never call Claude from a test
process.env.OCR_PROVIDER = "fixture"; // never run PaddleOCR from a test
process.env.QUEUE_PROVIDER = "local"; // in-process, so a test can publish directly to it
process.env.STORAGE_PROVIDER = "local";
process.env.OTP_PROVIDER = "mock";
process.env.EMAIL_PROVIDER = "console";
process.env.WHATSAPP_PROVIDER = "console";
process.env.PUSH_PROVIDER = "console";
process.env.AUTH_MODE = "local";
process.env.NODE_ENV = "test";
// The "Admin access" critical flow (spec §61 #19) needs a known allow-
// listed email — the e2e spec registers an account with exactly this
// address to exercise AdminGuard for real, rather than mocking it out.
process.env.ADMIN_ALLOWED_EMAILS = "e2e-admin@example.com";
