import { z } from "zod";

/// Single source of truth for every environment variable the API/worker rely on.
/// Mirrors .env.example — keep the two in sync. Validated once at process startup
/// (see loadEnv()) so a misconfigured deployment fails fast instead of at first use.
const baseEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "staging", "production"]).default("development"),
  API_PORT: z.coerce.number().default(3000),
  API_BASE_URL: z.string().url().default("http://localhost:3000"),
  DEFAULT_TIMEZONE: z.string().default("Asia/Kolkata"),

  DATABASE_URL: z.string().min(1),
  SUPABASE_URL: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),

  AUTH0_DOMAIN: z.string().optional(),
  AUTH0_AUDIENCE: z.string().optional(),
  AUTH0_CLIENT_ID: z.string().optional(),
  AUTH0_CLIENT_SECRET: z.string().optional(),
  AUTH0_M2M_CLIENT_ID: z.string().optional(),
  AUTH0_M2M_CLIENT_SECRET: z.string().optional(),
  AUTH0_DB_CONNECTION: z.string().default("Username-Password-Authentication"),

  // AUTH_MODE gates which AuthTokenService path issues/verifies session
  // tokens (see Decision D1 / docs/architecture/security.md). "local" signs
  // its own HS256 JWTs and must never run in production — same dev-only
  // contract as OTP_PROVIDER=mock. "auth0" is the spec-mandated real path.
  AUTH_MODE: z.enum(["local", "auth0"]).default("local"),
  JWT_DEV_SECRET: z.string().default("edubell-dev-secret-change-me"),
  JWT_ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().default(3600),
  JWT_REFRESH_TOKEN_TTL_SECONDS: z.coerce.number().default(2592000), // 30 days

  OTP_PROVIDER: z.enum(["mock", "http"]).default("mock"),
  OTP_HTTP_ENDPOINT: z.string().optional(),
  OTP_HTTP_API_KEY: z.string().optional(),
  OTP_CODE_LENGTH: z.coerce.number().default(6),
  OTP_TTL_SECONDS: z.coerce.number().default(300),
  OTP_MAX_ATTEMPTS: z.coerce.number().default(5),

  STORAGE_PROVIDER: z.enum(["local", "r2", "azure-blob"]).default("local"),
  LOCAL_STORAGE_ROOT: z.string().default("./storage/local"),
  R2_ACCOUNT_ID: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  R2_BUCKET_NAME: z.string().optional(),
  R2_ENDPOINT: z.string().optional(),
  R2_SIGNED_URL_TTL_SECONDS: z.coerce.number().default(300),
  // Azure Blob Storage (Phase 4 of the Azure production plan) — an
  // account-key connection string, not a SAS-token-only or Azure AD one,
  // since getSignedUrl needs account-key auth to mint per-blob SAS URLs
  // (see AzureBlobStorageProvider.getSignedUrl's assertion).
  AZURE_STORAGE_CONNECTION_STRING: z.string().optional(),
  AZURE_STORAGE_CONTAINER_NAME: z.string().optional(),

  // "local" is a pure in-process stand-in (fast, used by default/tests, but
  // invisible to a separately-running Python worker). "local-fs" is the
  // filesystem-backed dev queue added in Part 17 specifically to prove a
  // genuine cross-process Node <-> Python round trip without needing a real
  // Azure Service Bus namespace — see providers/queue/filesystem-queue.provider.ts.
  // "postgres" (cost-reduction cutover, replacing the former
  // azure-service-bus — Service Bus had a fixed monthly cost regardless of
  // usage) backs onto the same Postgres this app already needs — see
  // providers/queue/postgres-queue.provider.ts.
  QUEUE_PROVIDER: z.enum(["local", "local-fs", "postgres"]).default("local"),
  LOCAL_QUEUE_ROOT: z.string().default("./.local-queue"),
  // Shared secret authenticating the Python worker's polling calls to
  // apps/api's internal queue endpoints (internal-queue module) — the
  // worker has no Postgres access at all (Decision D4), so it reaches the
  // two worker-bound queues (document.scan.requested/document.process.requested)
  // over HTTP instead of a direct DB connection.
  INTERNAL_WORKER_SECRET: z.string().optional(),

  // "fixture" returns one canned candidate event (mirrors OCR_PROVIDER=fixture)
  // — lets a local run or CI test exercise the full extraction ->
  // business-rules -> Event-creation path without a live Claude key.
  AI_PROVIDER: z.enum(["claude", "azure-foundry", "null", "fixture"]).default("claude"),
  CLAUDE_API_KEY: z.string().optional(),
  CLAUDE_MODEL: z.string().default("claude-sonnet-4-5"),
  AI_PROMPT_SCHEMA_VERSION: z.string().default("v1"),
  // Azure AI Foundry (Phase 5 of the Azure production plan). Shared
  // endpoint/key across Node's narrow classify() use case and the Python
  // worker's heavy OCR->extraction pipeline; the worker additionally needs
  // two separate deployment names (below) for its cost-optimization model
  // tiering — a cheap text-only model for OCR-succeeded documents, a
  // stronger vision-capable model reserved for the low-confidence
  // vision-fallback path (spec §25/§56 cost control) — while Node's single
  // AZURE_FOUNDRY_DEPLOYMENT never needs vision at all.
  AZURE_FOUNDRY_ENDPOINT: z.string().optional(),
  AZURE_FOUNDRY_API_KEY: z.string().optional(),
  AZURE_FOUNDRY_API_VERSION: z.string().default("2024-10-21"),
  AZURE_FOUNDRY_DEPLOYMENT: z.string().optional(),
  AZURE_FOUNDRY_DEPLOYMENT_TEXT: z.string().optional(),
  AZURE_FOUNDRY_DEPLOYMENT_VISION: z.string().optional(),

  OCR_PROVIDER: z.enum(["paddleocr", "fixture"]).default("paddleocr"),
  PADDLEOCR_LANG: z.string().default("en"),
  // The master spec (§25) draws a HIGH/LOW OCR-confidence branch but gives no
  // numeric cutoff ("Do NOT use a vision LLM for every uploaded document" is
  // the only constraint) — 0.6 is this repo's own engineering default,
  // tunable without a deploy via SystemConfig later if needed.
  OCR_CONFIDENCE_THRESHOLD: z.coerce.number().min(0).max(1).default(0.6),
  // Image normalization (spec §22: "Use configurable: maximum dimensions,
  // compression quality" — no values given). Only images are normalized;
  // PDFs pass through unchanged per §22 ("do not blindly recompress").
  NORMALIZE_MAX_DIMENSION_PX: z.coerce.number().default(4000),
  NORMALIZE_JPEG_QUALITY: z.coerce.number().min(1).max(100).default(85),

  // Confidence-outcome routing (spec §32 names AUTO_ACCEPT/REVIEW_REQUIRED/
  // FAILED as the three outcomes but gives no formula or thresholds — these
  // two cut points are this repo's own engineering defaults.
  CONFIDENCE_AUTO_ACCEPT_MIN: z.coerce.number().min(0).max(1).default(0.8),
  CONFIDENCE_REVIEW_MIN: z.coerce.number().min(0).max(1).default(0.4),

  WHATSAPP_PROVIDER: z.enum(["console", "http"]).default("console"),
  WHATSAPP_HTTP_ENDPOINT: z.string().optional(),
  WHATSAPP_HTTP_API_KEY: z.string().optional(),

  EMAIL_PROVIDER: z.enum(["console", "http", "smtp"]).default("console"),
  EMAIL_HTTP_ENDPOINT: z.string().optional(),
  EMAIL_HTTP_API_KEY: z.string().optional(),
  EMAIL_FROM_ADDRESS: z.string().optional(),
  // GoDaddy Professional Email (Phase 6 of the Azure production plan) — a
  // plain mailbox product with no REST send API, so it needs real SMTP
  // (unlike EMAIL_PROVIDER=http's generic HTTP-POST vendor shape). Also
  // doubles as the initial real (non-mock) OTP delivery channel, since
  // shared-OTP already emails the same code sent by SMS — see
  // SmtpEmailProvider's doc comment.
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  WHATSAPP_WEEKLY_SUMMARY_CRON: z.string().default("0 20 * * FRI"),

  // Push reminder scheduling (Part 26) — spec §41 asks for reminder
  // scheduling but gives no lead time; both are this repo's own defaults.
  REMINDER_LEAD_TIME_HOURS: z.coerce.number().default(24),
  REMINDER_SCAN_CRON: z.string().default("*/15 * * * *"),

  PUSH_PROVIDER: z.enum(["console", "fcm-apns"]).default("console"),
  FCM_SERVICE_ACCOUNT_JSON: z.string().optional(),
  APNS_KEY_ID: z.string().optional(),
  APNS_TEAM_ID: z.string().optional(),
  APNS_BUNDLE_ID: z.string().optional(),
  // The actual .p8 Auth Key file contents (PEM) — APNS_KEY_ID/APNS_TEAM_ID
  // alone identify the key but can't sign anything without this.
  APNS_PRIVATE_KEY: z.string().optional(),

  CLAMAV_HOST: z.string().default("localhost"),
  CLAMAV_PORT: z.coerce.number().default(3310),

  JWT_CLOCK_TOLERANCE_SECONDS: z.coerce.number().default(10),
  RATE_LIMIT_TTL: z.coerce.number().default(60),
  RATE_LIMIT_MAX: z.coerce.number().default(20),

  // Part 30 hardening: unset/dev default reflects any origin (needed for
  // Expo Go / the admin SPA's dev server on an unpredictable local port);
  // production must name its real origins explicitly (see superRefine
  // below) — same "safe default that still fails fast in prod" shape as
  // every other *_PROVIDER=mock/local escape hatch in this schema.
  CORS_ALLOWED_ORIGINS: z.string().optional(),

  UPLOAD_MAX_FILE_SIZE_BYTES: z.coerce.number().default(15_728_640),
  UPLOAD_MAX_PDF_PAGES: z.coerce.number().default(30),
  UPLOAD_MAX_IMAGE_DIMENSION_PX: z.coerce.number().default(8000),
  UPLOAD_ALLOWED_MIME_TYPES: z
    .string()
    .default("application/pdf,image/jpeg,image/png,image/heic,image/heif,image/webp"),

  // Contact Us / support form (apps/api/src/support) — a much narrower
  // upload than general document upload (image/screenshot only, no PDF/page
  // checks), so it gets its own smaller size cap rather than reusing
  // UPLOAD_MAX_FILE_SIZE_BYTES.
  SUPPORT_EMAIL: z.string().default("support@edubell360.com"),
  SUPPORT_MAX_ATTACHMENT_SIZE_BYTES: z.coerce.number().default(5 * 1024 * 1024),

  // Admin access is authorized separately from parent sessions (spec §48,
  // Decision D9) but rides the same phone+email OTP/Google login every
  // parent uses (no second login system) — AdminGuard just checks the
  // resolved account's email against this comma-separated allowlist.
  // Unset/empty means "nobody" (secure-by-default), not "everybody".
  ADMIN_ALLOWED_EMAILS: z.string().optional(),
  // Cosmetic role labels for the admin console ("email1:Support,email2:Founder")
  // — NOT authorization (AdminGuard's flat ADMIN_ALLOWED_EMAILS allowlist is
  // the only access-control check). See AdminRoleDirectoryService.
  ADMIN_ROLE_LABELS: z.string().optional(),
  // Populates AnalyticsDailySnapshot once a day (spec §44-45) so the admin
  // dashboard can show trends, not just a live snapshot.
  ANALYTICS_SNAPSHOT_CRON: z.string().default("0 0 * * *"),
});

/// Dev-only escape hatches (AUTH_MODE=local, OTP_PROVIDER=mock) must never
/// reach production — this is the one place that's enforced regardless of
/// whether a call site remembers its own NODE_ENV check (defense in depth
/// alongside MockOTPProvider's/LocalTokenService's own guards).
export const envSchema = baseEnvSchema.superRefine((env, ctx) => {
  if (env.CONFIDENCE_REVIEW_MIN > env.CONFIDENCE_AUTO_ACCEPT_MIN) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["CONFIDENCE_REVIEW_MIN"],
      message: "CONFIDENCE_REVIEW_MIN must be <= CONFIDENCE_AUTO_ACCEPT_MIN.",
    });
  }
  if (env.NODE_ENV === "production") {
    if (env.AUTH_MODE === "local") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["AUTH_MODE"],
        message: "AUTH_MODE=local must never be used in production. Set AUTH_MODE=auth0.",
      });
    }
    if (env.OTP_PROVIDER === "mock") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["OTP_PROVIDER"],
        message: "OTP_PROVIDER=mock must never be used in production. Configure a real OTP vendor.",
      });
    }
    if (env.QUEUE_PROVIDER === "local" || env.QUEUE_PROVIDER === "local-fs") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["QUEUE_PROVIDER"],
        message: "QUEUE_PROVIDER=local/local-fs must never be used in production. Set QUEUE_PROVIDER=postgres.",
      });
    }
    if (!env.CORS_ALLOWED_ORIGINS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["CORS_ALLOWED_ORIGINS"],
        message: "CORS_ALLOWED_ORIGINS must be set explicitly in production — never reflect an arbitrary origin.",
      });
    }
  }
});

export type Env = z.infer<typeof baseEnvSchema>;
