import type { Env } from "@edubell/config";
import type { AppConfigService } from "./app-config.service";

/// Test-only helper: builds an object satisfying AppConfigService's public
/// surface without going through the real constructor (which calls
/// loadEnv(process.env) and requires a full, valid environment). Provider
/// unit tests only ever need a handful of keys, so overrides default to an
/// otherwise-empty env.
export function fakeAppConfigService(overrides: Partial<Env>): AppConfigService {
  const env = overrides as Env;
  return {
    get: (key: keyof Env) => env[key],
    all: env,
  } as AppConfigService;
}
