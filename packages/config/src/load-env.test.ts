import { describe, expect, it } from "vitest";
import { loadEnv } from "./load-env";

/// The env schema is the fail-fast gate for the whole app (a misconfigured
/// deployment should error at startup, not deep inside a provider) — see
/// AppConfigService (apps/api/src/config/app-config.service.ts).
describe("loadEnv", () => {
  it("throws a readable error when a required variable is missing", () => {
    expect(() => loadEnv({})).toThrowError(/DATABASE_URL/);
  });

  it("applies dev-safe defaults for every optional provider switch", () => {
    const env = loadEnv({ DATABASE_URL: "postgresql://localhost:5432/test" });
    expect(env.OTP_PROVIDER).toBe("mock");
    expect(env.STORAGE_PROVIDER).toBe("local");
    expect(env.QUEUE_PROVIDER).toBe("local");
    expect(env.WHATSAPP_PROVIDER).toBe("console");
    expect(env.PUSH_PROVIDER).toBe("console");
    expect(env.NODE_ENV).toBe("development");
    expect(env.AUTH_MODE).toBe("local");
  });

  it("coerces numeric env vars from strings", () => {
    const env = loadEnv({
      DATABASE_URL: "postgresql://localhost:5432/test",
      API_PORT: "4000",
      OTP_TTL_SECONDS: "600",
    });
    expect(env.API_PORT).toBe(4000);
    expect(env.OTP_TTL_SECONDS).toBe(600);
  });

  it("rejects an invalid enum-like provider value", () => {
    expect(() =>
      loadEnv({ DATABASE_URL: "postgresql://localhost:5432/test", OTP_PROVIDER: "carrier-pigeon" }),
    ).toThrowError(/OTP_PROVIDER/);
  });

  it("refuses to boot in production with AUTH_MODE=local (dev-only escape hatch)", () => {
    expect(() =>
      loadEnv({ DATABASE_URL: "postgresql://localhost:5432/test", NODE_ENV: "production", AUTH_MODE: "local" }),
    ).toThrowError(/AUTH_MODE.*production/s);
  });

  it("refuses to boot in production with OTP_PROVIDER=mock", () => {
    expect(() =>
      loadEnv({ DATABASE_URL: "postgresql://localhost:5432/test", NODE_ENV: "production", OTP_PROVIDER: "mock" }),
    ).toThrowError(/OTP_PROVIDER.*production/s);
  });

  it("refuses to boot in production with QUEUE_PROVIDER=local or local-fs (dev-only escape hatches)", () => {
    expect(() =>
      loadEnv({ DATABASE_URL: "postgresql://localhost:5432/test", NODE_ENV: "production", QUEUE_PROVIDER: "local" }),
    ).toThrowError(/QUEUE_PROVIDER.*production/s);
    expect(() =>
      loadEnv({ DATABASE_URL: "postgresql://localhost:5432/test", NODE_ENV: "production", QUEUE_PROVIDER: "local-fs" }),
    ).toThrowError(/QUEUE_PROVIDER.*production/s);
  });

  it("allows AUTH_MODE=local and OTP_PROVIDER=mock outside production", () => {
    expect(() =>
      loadEnv({ DATABASE_URL: "postgresql://localhost:5432/test", NODE_ENV: "development", AUTH_MODE: "local", OTP_PROVIDER: "mock" }),
    ).not.toThrow();
  });

  it("refuses to boot in production without CORS_ALLOWED_ORIGINS set (never reflect an arbitrary origin)", () => {
    expect(() =>
      loadEnv({ DATABASE_URL: "postgresql://localhost:5432/test", NODE_ENV: "production" }),
    ).toThrowError(/CORS_ALLOWED_ORIGINS.*production/s);
  });

  it("boots in production once every dev-only escape hatch is set to a real value", () => {
    expect(() =>
      loadEnv({
        DATABASE_URL: "postgresql://localhost:5432/test",
        NODE_ENV: "production",
        AUTH_MODE: "auth0",
        OTP_PROVIDER: "http",
        QUEUE_PROVIDER: "postgres",
        CORS_ALLOWED_ORIGINS: "https://app.edubell.example",
      }),
    ).not.toThrow();
  });
});
