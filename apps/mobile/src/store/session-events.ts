/// Lets api/client.ts (outside React) tell auth-context.tsx (inside React)
/// that the session just died — e.g. the access token expired AND the
/// refresh attempt also failed (refresh token itself expired/revoked).
/// A plain module-level callback rather than an import between the two
/// files directly, since auth-context.tsx already imports apiClient from
/// client.ts and the reverse import would be circular.
type UnauthorizedHandler = () => void;

let handler: UnauthorizedHandler | null = null;

export function setUnauthorizedHandler(next: UnauthorizedHandler | null): void {
  handler = next;
}

export function notifyUnauthorized(): void {
  handler?.();
}
