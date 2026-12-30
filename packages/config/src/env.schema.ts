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
  CLAUDE_API_KEY: z.string().optional(),
  CLAUDE_MODEL: z.string().default("claude-haiku-5-5"),

  // Document Engine (brief §3 D1/D3/D2, §6, §10) — the Node-side extraction
  // pipeline (apps/api/src/uploads), distinct from the above (legacy
  // apps/document-worker path, removed once this is proven out).
  // DOCUMENT_AI_PROVIDER mirrors AI_PROVIDER's shape one level up: "claude"
  // calls Anthropic directly; "bedrock" is D2's switchable AWS Bedrock India
  // fallback behind the same DocumentAIProvider interface, chosen by config
  // alone, no code changes.
  DOCUMENT_AI_PROVIDER: z.enum(["claude", "bedrock"]).default("claude"),
  // Sonnet 5.5 — the one-time escalation model (brief §6), never the default.
  CLAUDE_ESCALATION_MODEL: z.string().default("claude-sonnet-5-5"),
  // Brief §6: escalate once to Sonnet when doc/item confidence falls below
  // this, or the model itself flags needs_escalation_reason, or any item
  // failed the §11 schema (validation failure).
  EXTRACTION_CONFIDENCE_ESCALATION_MIN: z.coerce.number().min(0).max(1).default(0.9),
  AWS_BEDROCK_REGION: z.enum(["ap-south-1", "ap-south-2"]).default("ap-south-1"),
  AWS_BEDROCK_ACCESS_KEY_ID: z.string().optional(),
  AWS_BEDROCK_SECRET_ACCESS_KEY: z.string().optional(),
  // D2 fallback (brief §10) — AWS Bedrock's India geographic cross-Region
  // inference profile IDs (format `in.anthropic.<model>`), not the base
  // Anthropic model IDs CLAUDE_MODEL/CLAUDE_ESCALATION_MODEL use. Verified
  // against AWS's own announcement at build time (Dec 2026): India
  // in-country inference currently offers Claude Haiku 4.5 and Sonnet 5, not
  // the 5.5 generation D3 names for the primary Anthropic-API path — flagged
  // here rather than invented, since the brief says "verify current
  // availability" and the two generations genuinely differ today.
  BEDROCK_MODEL_ID: z.string().default("in.anthropic.claude-haiku-4-5-20251001-v1:0"),
  BEDROCK_ESCALATION_MODEL_ID: z.string().default("in.anthropic.claude-sonnet-5"),

  // Document Engine dedup (brief §8) — L2 perceptual-hash and L3
  // text-fingerprint near-duplicate thresholds. Brief Q2: "to be tuned on
  // beta data" — these are this repo's own starting defaults (dHash is a
  // 64-bit fingerprint; 10 is a commonly-cited "still the same image"
  // ceiling. SimHash is also 64-bit; 6 is a tighter ceiling since text
  // fingerprints are less noisy than image ones).
  PERCEPTUAL_HASH_MAX_HAMMING_DISTANCE: z.coerce.number().default(10),
  TEXT_FINGERPRINT_MAX_HAMMING_DISTANCE: z.coerce.number().default(6),
  // Brief §8 event-level dedup — Jaccard word-overlap floor for "title
  // similarity"; also this repo's own starting default (same Q2 caveat).
  DUPLICATE_TITLE_SIMILARITY_MIN: z.coerce.number().min(0).max(1).default(0.6),

  // Image normalization (spec §22: "Use configurable: maximum dimensions,
  // compression quality" — no values given). Only images are normalized;
  // PDFs pass through unchanged per §22 ("do not blindly recompress").
  NORMALIZE_MAX_DIMENSION_PX: z.coerce.number().default(4000),
  NORMALIZE_JPEG_QUALITY: z.coerce.number().min(1).max(100).default(85),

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

  // Brief §4: 20MB/file, 10 pages/PDF — supersedes this repo's earlier
  // 15MB/30-page engineering defaults ("where they differ, this brief
  // wins"). Shared by both the legacy Document pipeline and the new Upload
  // pipeline until the legacy one is removed.
  UPLOAD_MAX_FILE_SIZE_BYTES: z.coerce.number().default(20_971_520),
  UPLOAD_MAX_PDF_PAGES: z.coerce.number().default(10),
  UPLOAD_MAX_IMAGE_DIMENSION_PX: z.coerce.number().default(8000),
  UPLOAD_ALLOWED_MIME_TYPES: z
    .string()
    .default("application/pdf,image/jpeg,image/png,image/heic,image/heif,image/webp"),
  // Brief §4: 30 uploads per family per day.
  UPLOAD_DAILY_QUOTA_PER_FAMILY: z.coerce.number().default(30),
  // Brief §5 stage 2: "~10 min" short-lived write-only SAS URL.
  UPLOAD_SAS_URL_TTL_SECONDS: z.coerce.number().default(600),
  // D15: screenshots from the same family within this window are grouped
  // into one circular automatically.
  UPLOAD_GROUPING_WINDOW_SECONDS: z.coerce.number().default(300),
  // Brief §4: raw upload retention default (nightly purge job, brief §5
  // stage 8/§14) — kept on Upload, not the legacy Document model.
  RAW_RETENTION_DAYS: z.coerce.number().default(30),
  // Brief §5 stage 6 / §14: requeue with backoff while attempts remain,
  // then poison queue + alert. Supersedes postgres-queue.provider.ts's
  // previous hardcoded 5.
  QUEUE_MAX_DELIVERY_COUNT: z.coerce.number().default(3),
  // Brief §5 stage 8 nightly cleanup job (RetentionService) — purges raw
  // blob bytes older than RAW_RETENTION_DAYS; keeps the Upload row, hash and
  // any family_items it produced.
  RAW_RETENTION_PURGE_CRON: z.string().default("0 3 * * *"),
  // Brief §14 observability — queue age, Sonnet escalation rate, dedup-hit
  // drop, edit/reject rate, Claude error rate. No paging vendor exists in
  // this repo (same gap postgres-queue.provider.ts's POISON_QUEUE marker
  // already documents) — PipelineHealthService logs a distinctly-markered
  // ERROR line per breached threshold instead, on this cadence.
  PIPELINE_HEALTH_CHECK_CRON: z.string().default("*/5 * * * *"),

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
