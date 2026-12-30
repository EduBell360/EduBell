/// TypeScript port of apps/document-worker/src/providers/ai/retry.py's
/// retry-with-backoff helper, same semantics: only transient failures
/// (rate limits, server-side 5xx, connection blips) are retried, capped at
/// 3 attempts by default. A validation failure or a real rejection
/// (400/401/403/404) raises immediately — retrying those wastes a paid
/// call and will just fail again identically.
const DEFAULT_RETRYABLE_STATUS_CODES = new Set([429, 500, 502, 503, 504]);

export interface RetryWithBackoffOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  retryableStatusCodes?: Set<number>;
  isRetryableError?: (error: unknown) => boolean;
  sleep?: (ms: number) => Promise<void>;
}

function getStatusCode(error: unknown): number | undefined {
  return typeof error === "object" && error !== null && "status" in error
    ? (error as { status?: unknown }).status as number | undefined
    : undefined;
}

export async function retryWithBackoff<T>(fn: () => Promise<T>, options: RetryWithBackoffOptions = {}): Promise<T> {
  const {
    maxAttempts = 3,
    baseDelayMs = 1000,
    retryableStatusCodes = DEFAULT_RETRYABLE_STATUS_CODES,
    isRetryableError,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  } = options;

  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      const statusCode = getStatusCode(error);
      const retryable = (isRetryableError?.(error) ?? false) || (statusCode !== undefined && retryableStatusCodes.has(statusCode));
      if (!retryable || attempt === maxAttempts - 1) {
        throw error;
      }
      lastError = error;
      const delay = baseDelayMs * 2 ** attempt;
      // eslint-disable-next-line no-await-in-loop
      await sleep(delay);
    }
  }
  // Unreachable — the loop above always returns or throws — but keeps
  // the type checker happy.
  throw lastError;
}
