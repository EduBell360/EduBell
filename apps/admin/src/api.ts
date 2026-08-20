// Namespace import, not a named one: @edubell/api-client's compiled dist/
// output is CommonJS (every internal package's is — see CLAUDE.md), and
// Vite's production (Rollup) build cannot statically prove a named export
// through that package's `export * from "./client"` re-export the way a
// namespace import's runtime property access can. Destructuring straight
// off a named import here reproducibly fails only the `vite build` step
// (tsc and `vite dev` both accept it), so this is a real interop
// workaround, not a style choice.
import * as ApiClientPackage from "@edubell/api-client";
const { ApiClient, ApiError } = ApiClientPackage;
export { ApiError };

/// Admin auth is not a second login system (spec §48, Decision D9) — it's
/// the exact same phone+email OTP flow the mobile app uses, gated by
/// AdminGuard's server-side email allowlist. This app only ever needs an
/// email + code, since an admin's account already has both identifiers
/// from having signed up normally at some point.
const TOKEN_KEY = "edubell-admin-token";
const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000/api/v1";

export function getStoredToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function storeToken(token: string): void {
  sessionStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
  sessionStorage.removeItem(TOKEN_KEY);
}

export const apiClient = new ApiClient({
  baseUrl: BASE_URL,
  getAccessToken: async () => getStoredToken(),
});

export interface RequestOtpResponse {
  status: "OTP_SENT" | "NEEDS_SECOND_IDENTIFIER";
  missing?: "phoneNumber" | "email";
}

export interface TokenResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresIn: number;
}

export function requestOtp(email: string): Promise<RequestOtpResponse> {
  return apiClient.post<RequestOtpResponse>("/auth/otp/request", { email });
}

export function verifyOtp(email: string, code: string): Promise<TokenResponse> {
  return apiClient.post<TokenResponse>("/auth/otp/verify", { email, code });
}

export interface AggregateMetrics {
  accounts: { total: number; active: number; deletedLast30Days: number };
  children: { total: number; active: number };
  documentsByStatus: Record<string, number>;
  eventsByType: Record<string, number>;
  eventsByConfidenceOutcome: Record<string, number>;
  notifications: { sentLast7Days: number; failedLast7Days: number };
  generatedAt: string;
}

export interface AggregateMetricsHistoryEntry {
  snapshotDate: string;
  metrics: AggregateMetrics;
}

export function getDashboard(): Promise<AggregateMetrics> {
  return apiClient.get<AggregateMetrics>("/admin/dashboard");
}

export function getAggregate(days = 30): Promise<{ current: AggregateMetrics; history: AggregateMetricsHistoryEntry[] }> {
  return apiClient.get(`/analytics/aggregate?days=${days}`);
}
