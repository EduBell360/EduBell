import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { ApiClient } from "@edubell/api-client";
import { notifyUnauthorized } from "../store/session-events";

const ACCESS_TOKEN_KEY = "edubell.accessToken";
const REFRESH_TOKEN_KEY = "edubell.refreshToken";

/// expo-secure-store wraps the OS keychain/keystore — the only place session
/// tokens are ever persisted on-device (never AsyncStorage/plain storage,
/// since these are bearer credentials — spec §52).
export const tokenStorage = {
  async getAccessToken(): Promise<string | null> {
    return SecureStore.getItemAsync(ACCESS_TOKEN_KEY);
  },
  async getRefreshToken(): Promise<string | null> {
    return SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
  },
  async setTokens(accessToken: string, refreshToken: string): Promise<void> {
    await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, accessToken);
    await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken);
  },
  async clear(): Promise<void> {
    await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY);
    await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
  },
};

export const apiBaseUrl = (Constants.expoConfig?.extra?.apiBaseUrl as string | undefined) ?? "http://localhost:3000";

/// Access tokens are short-lived (an hour or less — see
/// JWT_ACCESS_TOKEN_TTL_SECONDS) but the mobile app never called
/// POST /auth/token/refresh with the refresh token it already stores
/// alongside it, so any session older than that TTL hit a bare 401 on its
/// very next request with no recovery (reported: "cannot open app, API
/// request failed with 401"). This refreshes once via a raw fetch —
/// deliberately not the shared apiClient below, since calling back into the
/// same client that just 401'd (and is about to call this again) would
/// recurse — and only forces a logout (via notifyUnauthorized) if the
/// refresh token itself has also expired/been revoked.
async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = await tokenStorage.getRefreshToken();
  if (!refreshToken) {
    notifyUnauthorized();
    return null;
  }

  try {
    const response = await fetch(`${apiBaseUrl}/api/v1/auth/token/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
    });
    if (!response.ok) {
      await tokenStorage.clear();
      notifyUnauthorized();
      return null;
    }
    const tokens = (await response.json()) as { accessToken: string; refreshToken: string };
    await tokenStorage.setTokens(tokens.accessToken, tokens.refreshToken);
    return tokens.accessToken;
  } catch {
    // A network hiccup during refresh shouldn't log the parent out — let
    // the original request's own ApiError surface instead.
    return null;
  }
}

/// Single shared client for every screen — always resolves the current
/// access token lazily (never cached in a variable) so a token refresh
/// elsewhere is picked up on the very next request.
export const apiClient = new ApiClient({
  baseUrl: `${apiBaseUrl}/api/v1`,
  getAccessToken: () => tokenStorage.getAccessToken(),
  onUnauthorized: refreshAccessToken,
});
