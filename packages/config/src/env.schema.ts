import { z } from "zod";

/// Single source of truth for every environment variable the API/worker rely on.
/// Mirrors .env.example — keep the two in sync. Validated once at process startup
/// (see loadEnv()) so a misconfigured deployment fails fast instead of at first use.
export const envSchema = z.object({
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

  OTP_PROVIDER: z.enum(["mock", "http"]).default("mock"),
  OTP_HTTP_ENDPOINT: z.string().optional(),
  OTP_HTTP_API_KEY: z.string().optional(),
  OTP_CODE_LENGTH: z.coerce.number().default(6),
  OTP_TTL_SECONDS: z.coerce.number().default(300),
  OTP_MAX_ATTEMPTS: z.coerce.number().default(5),

  STORAGE_PROVIDER: z.enum(["local", "r2"]).default("local"),
  LOCAL_STORAGE_ROOT: z.string().default("./storage/local"),
  R2_ACCOUNT_ID: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  R2_BUCKET_NAME: z.string().optional(),
  R2_ENDPOINT: z.string().optional(),
  R2_SIGNED_URL_TTL_SECONDS: z.coerce.number().default(300),

  QUEUE_PROVIDER: z.enum(["local", "azure-service-bus"]).default("local"),
  AZURE_SERVICE_BUS_CONNECTION_STRING: z.string().optional(),
  AZURE_SERVICE_BUS_NAMESPACE: z.string().optional(),

  AI_PROVIDER: z.enum(["claude", "null"]).default("claude"),
  CLAUDE_API_KEY: z.string().optional(),
  CLAUDE_MODEL: z.string().default("claude-sonnet-4-5"),
  AI_PROMPT_SCHEMA_VERSION: z.string().default("v1"),

  OCR_PROVIDER: z.enum(["paddleocr", "fixture"]).default("paddleocr"),
  PADDLEOCR_LANG: z.string().default("en"),

  WHATSAPP_PROVIDER: z.enum(["console", "http"]).default("console"),
  WHATSAPP_HTTP_ENDPOINT: z.string().optional(),
  WHATSAPP_HTTP_API_KEY: z.string().optional(),
  WHATSAPP_WEEKLY_SUMMARY_CRON: z.string().default("0 20 * * FRI"),

  PUSH_PROVIDER: z.enum(["console", "fcm-apns"]).default("console"),
  FCM_SERVICE_ACCOUNT_JSON: z.string().optional(),
  APNS_KEY_ID: z.string().optional(),
  APNS_TEAM_ID: z.string().optional(),
  APNS_BUNDLE_ID: z.string().optional(),

  CLAMAV_HOST: z.string().default("localhost"),
  CLAMAV_PORT: z.coerce.number().default(3310),

  JWT_CLOCK_TOLERANCE_SECONDS: z.coerce.number().default(10),
  RATE_LIMIT_TTL: z.coerce.number().default(60),
  RATE_LIMIT_MAX: z.coerce.number().default(20),

  UPLOAD_MAX_FILE_SIZE_BYTES: z.coerce.number().default(15_728_640),
  UPLOAD_MAX_PDF_PAGES: z.coerce.number().default(30),
  UPLOAD_MAX_IMAGE_DIMENSION_PX: z.coerce.number().default(8000),
  UPLOAD_ALLOWED_MIME_TYPES: z
    .string()
    .default("application/pdf,image/jpeg,image/png,image/heic,image/heif,image/webp"),

  ADMIN_ALLOWED_EMAILS: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;
