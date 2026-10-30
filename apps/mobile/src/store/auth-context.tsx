import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiClient, tokenStorage } from "../api/client";
import { setUnauthorizedHandler } from "./session-events";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

/// Smart single-identifier login: either field can be omitted — the server
/// resolves the other side for a returning account, or asks for it back
/// (see RequestOtpResult) if this identifier has never been seen before.
export interface OtpIdentifiers {
  phoneNumber?: string;
  email?: string;
}

export interface RequestOtpResult {
  status: "OTP_SENT" | "NEEDS_SECOND_IDENTIFIER";
  missing?: "phoneNumber" | "email";
}

/// Only matter the one time a verifyOtp call actually creates a brand-new
/// account (signup.tsx's name step) — ignored for a returning account.
export interface SignupName {
  firstName?: string;
  lastName?: string;
}

interface TokenResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresIn: number;
}

interface AuthContextValue {
  status: AuthStatus;
  /// POST /auth/otp/request — no session created yet. Sends ONE code via
  /// both SMS and email (whichever the account has on file); may come back
  /// NEEDS_SECOND_IDENTIFIER for a never-seen identifier with no account.
  requestOtp: (identifiers: OtpIdentifiers) => Promise<RequestOtpResult>;
  /// POST /auth/otp/verify — on success, persists tokens to SecureStore and
  /// flips status to "authenticated"; every other screen reacts to that.
  verifyOtp: (identifiers: OtpIdentifiers, code: string, name?: SignupName) => Promise<void>;
  /// Persists an already-issued token pair and flips to "authenticated" —
  /// used by GoogleSignInButton/google-complete.tsx, which get tokens back
  /// from /auth/social/google(/complete) instead of the OTP endpoints.
  signInWithTokens: (accessToken: string, refreshToken: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/// Wraps the whole app (see app/_layout.tsx). Resolves "loading" once on
/// mount by checking SecureStore for a previously-persisted access token —
/// this is what lets a returning parent skip straight to List View instead
/// of the login screen every time they open the app.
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

  // Fired by api/client.ts's onUnauthorized hook once a 401's refresh
  // attempt also fails (refresh token expired/revoked) — tokens are already
  // cleared by then, this just flips status so (app)/_layout.tsx's guard
  // bounces to login instead of leaving whatever screen was mid-request
  // stuck on a thrown 401.
  useEffect(() => {
    setUnauthorizedHandler(() => setStatus("unauthenticated"));
    return () => setUnauthorizedHandler(null);
  }, []);

  const requestOtp = useCallback(async (identifiers: OtpIdentifiers) => {
    return apiClient.post<RequestOtpResult>("/auth/otp/request", identifiers);
  }, []);

  const verifyOtp = useCallback(async (identifiers: OtpIdentifiers, code: string, name?: SignupName) => {
    const result = await apiClient.post<TokenResponse>("/auth/otp/verify", { ...identifiers, code, ...name });
    await tokenStorage.setTokens(result.accessToken, result.refreshToken);
    setStatus("authenticated");
  }, []);

  const signInWithTokens = useCallback(async (accessToken: string, refreshToken: string) => {
    await tokenStorage.setTokens(accessToken, refreshToken);
    setStatus("authenticated");
  }, []);

  const logout = useCallback(async () => {
    await tokenStorage.clear();
    setStatus("unauthenticated");
  }, []);

  return (
    <AuthContext.Provider value={{ status, requestOtp, verifyOtp, signInWithTokens, logout }}>{children}</AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth() must be called within an AuthProvider (see app/_layout.tsx).");
  }
  return ctx;
}
