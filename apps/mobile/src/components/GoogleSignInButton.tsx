import React, { useEffect } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import * as AuthSession from "expo-auth-session";
import * as WebBrowser from "expo-web-browser";
import Constants from "expo-constants";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, typography } from "@edubell/ui";
import { ApiError } from "@edubell/api-client";
import { apiClient } from "../api/client";
import { useAuth } from "../store/auth-context";

WebBrowser.maybeCompleteAuthSession();

interface GoogleAuthResult {
  status: "SIGNED_IN" | "NEEDS_PHONE_NUMBER";
  accessToken?: string;
  refreshToken?: string;
  ticket?: string;
  email?: string;
}

const AUTH0_DOMAIN = (Constants.expoConfig?.extra?.auth0Domain as string | undefined) || "";
const AUTH0_NATIVE_CLIENT_ID = (Constants.expoConfig?.extra?.auth0NativeClientId as string | undefined) || "";
const IS_CONFIGURED = Boolean(AUTH0_DOMAIN && AUTH0_NATIVE_CLIENT_ID);

export interface GoogleSignInButtonProps {
  onError: (message: string) => void;
}

/// "Continue with Google" — routes through Auth0's Universal Login
/// (connection=google-oauth2) rather than talking to Google directly, so
/// session-token issuance stays on the exact same AuthTokenService path
/// every other login method already uses (Decision D1; see
/// AuthService.loginWithGoogle server-side). Requires a Google social
/// connection enabled in the Auth0 dashboard, plus AUTH0_DOMAIN and a
/// Native Auth0 application's client ID filled into app.json's `extra` —
/// same "code-complete but credential-gated until configured" pattern as
/// every other provider in this codebase (see MockOTPProvider,
/// Auth0ManagementClient). The button disables itself rather than crashing
/// when those aren't set.
export function GoogleSignInButton({ onError }: GoogleSignInButtonProps) {
  const { signInWithTokens } = useAuth();
  const redirectUri = AuthSession.makeRedirectUri({ scheme: "edubell" });
  console.log("[GoogleSignInButton] redirectUri:", redirectUri);
  const discovery = { authorizationEndpoint: `https://${AUTH0_DOMAIN}/authorize` };

  const [request, response, promptAsync] = AuthSession.useAuthRequest(
    {
      clientId: AUTH0_NATIVE_CLIENT_ID || "not-configured",
      redirectUri,
      responseType: AuthSession.ResponseType.Code,
      usePKCE: true,
      scopes: ["openid", "profile", "email"],
      extraParams: { connection: "google-oauth2" },
    },
    discovery,
  );

  useEffect(() => {
    if (response?.type === "success" && request?.codeVerifier) {
      exchange(response.params.code, request.codeVerifier);
    } else if (response?.type === "error") {
      onError("Google sign-in was cancelled or failed.");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [response]);

  async function exchange(code: string, codeVerifier: string) {
    try {
      const result = await apiClient.post<GoogleAuthResult>("/auth/social/google", {
        code,
        codeVerifier,
        redirectUri,
        clientId: AUTH0_NATIVE_CLIENT_ID,
      });

      if (result.status === "SIGNED_IN" && result.accessToken && result.refreshToken) {
        await signInWithTokens(result.accessToken, result.refreshToken);
        router.replace("/(app)/(tabs)/list");
      } else if (result.status === "NEEDS_PHONE_NUMBER" && result.ticket) {
        router.push({ pathname: "/(auth)/google-complete", params: { ticket: result.ticket, email: result.email ?? "" } });
      } else {
        onError("Couldn't complete Google sign-in. Please try again.");
      }
    } catch (err) {
      onError(err instanceof ApiError ? "Couldn't complete Google sign-in. Please try again." : "Network error. Please try again.");
    }
  }

  const disabled = !IS_CONFIGURED || !request;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Continue with Google"
      disabled={disabled}
      onPress={() => promptAsync()}
      style={({ pressed }) => [styles.button, disabled && styles.disabled, pressed && !disabled && styles.pressed]}
    >
      <Ionicons name="logo-google" size={20} color={colors.text} style={styles.icon} />
      <Text style={styles.label}>Continue with Google</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingVertical: spacing.md - 2,
    marginTop: spacing.sm,
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.85,
  },
  icon: {
    marginRight: spacing.sm,
  },
  label: {
    ...typography.bodyBold,
    color: colors.text,
  },
});
