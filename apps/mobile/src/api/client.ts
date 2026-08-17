import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { ApiClient } from "@edubell/api-client";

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

/// Single shared client for every screen — always resolves the current
/// access token lazily (never cached in a variable) so a token refresh
/// elsewhere is picked up on the very next request.
export const apiClient = new ApiClient({
  baseUrl: `${apiBaseUrl}/api/v1`,
  getAccessToken: () => tokenStorage.getAccessToken(),
});
