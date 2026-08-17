import { envSchema, type Env } from "./env.schema";

/// Validates process.env against envSchema and fails fast with a readable error
/// on misconfiguration, rather than surfacing an obscure error deep in a provider.
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return result.data;
}
