import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiClient, tokenStorage } from "../api/client";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

interface TokenResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresIn: number;
}

interface AuthContextValue {
  status: AuthStatus;
  /// POST /auth/otp/request — no session created yet, just triggers SMS delivery.
  requestOtp: (phoneNumber: string) => Promise<void>;
  /// POST /auth/otp/verify — on success, persists tokens to SecureStore and
  /// flips status to "authenticated"; every other screen reacts to that.
  verifyOtp: (phoneNumber: string, code: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/// Wraps the whole app (see app/_layout.tsx). Resolves "loading" once on
/// mount by checking SecureStore for a previously-persisted access token —
/// this is what lets a returning parent skip straight to the dashboard
/// instead of the login screen every time they open the app.
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = await tokenStorage.getAccessToken();
      if (!cancelled) {
        setStatus(token ? "authenticated" : "unauthenticated");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const requestOtp = useCallback(async (phoneNumber: string) => {
    await apiClient.post("/auth/otp/request", { phoneNumber });
  }, []);

  const verifyOtp = useCallback(async (phoneNumber: string, code: string) => {
    const result = await apiClient.post<TokenResponse>("/auth/otp/verify", { phoneNumber, code });
    await tokenStorage.setTokens(result.accessToken, result.refreshToken);
    setStatus("authenticated");
  }, []);

  const logout = useCallback(async () => {
    await tokenStorage.clear();
    setStatus("unauthenticated");
  }, []);

  return <AuthContext.Provider value={{ status, requestOtp, verifyOtp, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth() must be called within an AuthProvider (see app/_layout.tsx).");
  }
  return ctx;
}
