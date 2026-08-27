import { ApiError } from "@edubell/api-client";

/// Distinguishes a real server-side rejection (a validation message, or any
/// other explicit error string the API returned) from a network-level
/// failure — the request never reaching the server at all (e.g. the dev API
/// restarting mid-request, or no connectivity). Both used to collapse into
/// the same generic "couldn't save" message, which reads as a permanent
/// failure even when it's actually a transient connectivity blip worth just
/// retrying.
export function describeApiError(err: unknown, fallback: string): string {
  if (!(err instanceof ApiError)) {
    return "Couldn't reach the server. Check your connection and try again.";
  }
  const message = (err.body as { message?: unknown } | undefined)?.message;
  if (Array.isArray(message) && typeof message[0] === "string") {
    return message[0];
  }
  if (typeof message === "string") {
    return message;
  }
  return fallback;
}
