import { Injectable } from "@nestjs/common";
import { loadEnv, type Env } from "@edubell/config";

/// Validates and exposes process.env once at startup (fail-fast on misconfiguration)
/// via the shared @edubell/config schema, rather than each module reading
/// process.env ad hoc.
@Injectable()
export class AppConfigService {
  private readonly env: Env;

  constructor() {
    this.env = loadEnv();
  }

  get<K extends keyof Env>(key: K): Env[K] {
    return this.env[key];
  }

  get all(): Readonly<Env> {
    return this.env;
  }
}
