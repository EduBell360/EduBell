import { Injectable, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { randomBytes } from "node:crypto";
import * as jwt from "jsonwebtoken";
import jwksClient from "jwks-rsa";
import { AppConfigService } from "../../config/app-config.service";
import type { IssuedTokens, RefreshedTokens, TokenClaims } from "./token.types";

interface Auth0TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}

/// Real Auth0 implementation of Decision D1: our own OTP challenge/response
/// (OtpChallengeService) already established who the user is: Auth0's job
/// starts *after* that, purely as the session-token issuer/verifier the
/// rest of the system trusts (spec §11 — "use Auth0, no custom auth").
///
/// The mechanism (documented in docs/architecture/security.md): Auth0
/// Database connections don't have a native "phone number" identity for
/// Resource-Owner-Password-Grant, so each phone number maps to a synthetic
/// email (`phone-<digits>@auth.edubell.internal`) in a Database connection.
/// On every successful OTP verification we mint a fresh, random,
/// short-lived-in-memory-only password via the Management API (create the
/// user on first login, reset the password on every subsequent login), then
/// immediately exchange it via ROPG for a real Auth0-issued access token.
/// We never persist that password ourselves — knowing it for longer than
/// this one request would defeat the point of "the OTP is the credential".
///
/// Requires one manual, one-time Auth0 dashboard step: enable the "Password"
/// grant type on the AUTH0_CLIENT_ID application (Advanced Settings > Grant
/// Types). Untested against a live tenant (user decision: mock everything
/// for now) — code-complete and inert until AUTH0_* env vars are set,
/// following the same pattern as CloudflareR2Provider/ClaudeProvider.
@Injectable()
export class Auth0ManagementClient {
  private managementTokenCache: { token: string; expiresAt: number } | null = null;
  private jwks: jwksClient.JwksClient | null = null;

  constructor(private readonly config: AppConfigService) {}

  private assertConfigured(): void {
    const required = ["AUTH0_DOMAIN", "AUTH0_AUDIENCE", "AUTH0_CLIENT_ID", "AUTH0_CLIENT_SECRET", "AUTH0_M2M_CLIENT_ID", "AUTH0_M2M_CLIENT_SECRET"] as const;
    const missing = required.filter((key) => !this.config.get(key));
    if (missing.length > 0) {
      throw new Error(`AUTH_MODE=auth0 selected but missing env vars: ${missing.join(", ")}. See .env.example.`);
    }
  }

  private syntheticEmail(phoneNumber: string): string {
    const digits = phoneNumber.replace(/\D/g, "");
    return `phone-${digits}@auth.edubell.internal`;
  }

  private async getManagementToken(): Promise<string> {
    if (this.managementTokenCache && this.managementTokenCache.expiresAt > Date.now() + 30_000) {
      return this.managementTokenCache.token;
    }
    const domain = this.config.get("AUTH0_DOMAIN");
    const response = await fetch(`https://${domain}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        grant_type: "client_credentials",
        client_id: this.config.get("AUTH0_M2M_CLIENT_ID"),
        client_secret: this.config.get("AUTH0_M2M_CLIENT_SECRET"),
        audience: `https://${domain}/api/v2/`,
      }),
    });
    if (!response.ok) {
      throw new Error(`Auth0 Management API token request failed: ${response.status}`);
    }
    const body = (await response.json()) as Auth0TokenResponse;
    this.managementTokenCache = { token: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
    return body.access_token;
  }

  private async findUserByEmail(managementToken: string, email: string): Promise<{ user_id: string } | null> {
    const domain = this.config.get("AUTH0_DOMAIN");
    const response = await fetch(`https://${domain}/api/v2/users-by-email?email=${encodeURIComponent(email)}`, {
      headers: { Authorization: `Bearer ${managementToken}` },
    });
    if (!response.ok) {
      throw new Error(`Auth0 users-by-email lookup failed: ${response.status}`);
    }
    const users = (await response.json()) as Array<{ user_id: string }>;
    return users[0] ?? null;
  }

  private async createUser(
    managementToken: string,
    email: string,
    password: string,
    phoneNumber: string,
  ): Promise<{ user_id: string }> {
    const domain = this.config.get("AUTH0_DOMAIN");
    const response = await fetch(`https://${domain}/api/v2/users`, {
      method: "POST",
      headers: { Authorization: `Bearer ${managementToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        connection: this.config.get("AUTH0_DB_CONNECTION"),
        email,
        password,
        email_verified: true,
        user_metadata: { phoneNumber },
      }),
    });
    if (!response.ok) {
      throw new Error(`Auth0 create-user failed: ${response.status}`);
    }
    return response.json() as Promise<{ user_id: string }>;
  }

  private async resetPassword(managementToken: string, userId: string, password: string): Promise<void> {
    const domain = this.config.get("AUTH0_DOMAIN");
    const response = await fetch(`https://${domain}/api/v2/users/${encodeURIComponent(userId)}`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${managementToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (!response.ok) {
      throw new Error(`Auth0 password reset failed: ${response.status}`);
    }
  }

  private async passwordGrant(email: string, password: string): Promise<Auth0TokenResponse> {
    const domain = this.config.get("AUTH0_DOMAIN");
    const response = await fetch(`https://${domain}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        grant_type: "password",
        username: email,
        password,
        client_id: this.config.get("AUTH0_CLIENT_ID"),
        client_secret: this.config.get("AUTH0_CLIENT_SECRET"),
        audience: this.config.get("AUTH0_AUDIENCE"),
        scope: "openid profile offline_access",
      }),
    });
    if (!response.ok) {
      throw new Error(
        `Auth0 password-grant token exchange failed: ${response.status}. ` +
          "Check that the 'Password' grant type is enabled on the AUTH0_CLIENT_ID application.",
      );
    }
    return response.json() as Promise<Auth0TokenResponse>;
  }

  async authenticate(phoneNumber: string): Promise<IssuedTokens> {
    this.assertConfigured();
    const email = this.syntheticEmail(phoneNumber);
    const managementToken = await this.getManagementToken();
    const password = randomBytes(24).toString("base64url");

    let user = await this.findUserByEmail(managementToken, email);
    if (!user) {
      user = await this.createUser(managementToken, email, password, phoneNumber);
    } else {
      await this.resetPassword(managementToken, user.user_id, password);
    }

    const tokens = await this.passwordGrant(email, password);
    return {
      externalUserId: user.user_id,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token ?? "",
      expiresIn: tokens.expires_in,
    };
  }

  async refreshTokens(refreshToken: string): Promise<RefreshedTokens> {
    this.assertConfigured();
    const domain = this.config.get("AUTH0_DOMAIN");
    const response = await fetch(`https://${domain}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        client_id: this.config.get("AUTH0_CLIENT_ID"),
        client_secret: this.config.get("AUTH0_CLIENT_SECRET"),
      }),
    });
    // The app signs the parent out on a 401, so an Auth0 outage or rate limit
    // must not look like a refused token.
    if (response.status >= 500 || response.status === 429) {
      throw new ServiceUnavailableException("Sign-in service is unavailable. Please try again.");
    }
    if (!response.ok) {
      throw new UnauthorizedException("Invalid or expired refresh token.");
    }
    const tokens = (await response.json()) as Auth0TokenResponse;
    return {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token ?? refreshToken,
      expiresIn: tokens.expires_in,
    };
  }

  /// Real Auth0 access tokens are RS256, signed by a key identified by the
  /// token's `kid` header and published at Auth0's JWKS endpoint — this is
  /// the actual "Auth0 JWT validation" spec §11/§52 requires. Fully
  /// unit-testable without a live tenant by pointing `jwksUri` at a test
  /// server backed by a self-generated RSA keypair (see the spec file).
  async verifyAccessToken(token: string): Promise<TokenClaims> {
    this.assertConfigured();
    const domain = this.config.get("AUTH0_DOMAIN");
    const publicKey = await this.getSigningPublicKey(token);

    return new Promise<TokenClaims>((resolve, reject) => {
      jwt.verify(
        token,
        publicKey,
        {
          algorithms: ["RS256"],
          audience: this.config.get("AUTH0_AUDIENCE"),
          issuer: `https://${domain}/`,
          clockTolerance: this.config.get("JWT_CLOCK_TOLERANCE_SECONDS"),
        },
        (err, claims) => {
          if (err || !claims || typeof claims === "string") {
            reject(new UnauthorizedException("Invalid or expired session."));
            return;
          }
          resolve(claims as unknown as TokenClaims);
        },
      );
    });
  }

  /// "Continue with Google" (via Auth0's Universal Login,
  /// connection=google-oauth2): the mobile app runs the authorization-code
  /// + PKCE dance itself (expo-auth-session) and hands us just the code —
  /// this is the server-side half of that exchange, using Auth0's
  /// /oauth/token endpoint like every other grant type here. Only needs
  /// AUTH0_DOMAIN (not the full assertConfigured() set) since a Native
  /// Auth0 application doesn't have a client secret to check.
  async exchangeAuthorizationCode(params: {
    code: string;
    codeVerifier: string;
    redirectUri: string;
    clientId: string;
  }): Promise<{ idToken: string }> {
    const domain = this.config.get("AUTH0_DOMAIN");
    if (!domain) {
      throw new UnauthorizedException("Google sign-in isn't configured yet. Please try again later.");
    }
    const response = await fetch(`https://${domain}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        grant_type: "authorization_code",
        client_id: params.clientId,
        code: params.code,
        code_verifier: params.codeVerifier,
        redirect_uri: params.redirectUri,
      }),
    });
    if (!response.ok) {
      throw new UnauthorizedException("Google sign-in failed. Please try again.");
    }
    const body = (await response.json()) as { id_token?: string };
    if (!body.id_token) {
      throw new UnauthorizedException("Google sign-in failed. Please try again.");
    }
    return { idToken: body.id_token };
  }

  /// Verifies the ID token Auth0 issued for the Google sign-in above — same
  /// RS256/JWKS mechanism as verifyAccessToken, but audienced to the
  /// client (not AUTH0_AUDIENCE), since ID tokens identify the *app*, not
  /// an API. Only `sub`/`email`/`email_verified` are ever read from it.
  async verifyIdToken(idToken: string, clientId: string): Promise<{ sub: string; email?: string; emailVerified?: boolean }> {
    const domain = this.config.get("AUTH0_DOMAIN");
    const publicKey = await this.getSigningPublicKey(idToken);

    return new Promise((resolve, reject) => {
      jwt.verify(
        idToken,
        publicKey,
        { algorithms: ["RS256"], audience: clientId, issuer: `https://${domain}/` },
        (err, claims) => {
          if (err || !claims || typeof claims === "string") {
            reject(new UnauthorizedException("Invalid Google identity token."));
            return;
          }
          resolve({
            sub: claims.sub as string,
            email: claims.email as string | undefined,
            emailVerified: claims.email_verified as boolean | undefined,
          });
        },
      );
    });
  }

  private async getSigningPublicKey(token: string): Promise<string> {
    const domain = this.config.get("AUTH0_DOMAIN");
    const decoded = jwt.decode(token, { complete: true });
    if (!decoded || typeof decoded === "string" || !decoded.header.kid) {
      throw new UnauthorizedException("Malformed token.");
    }
    if (!this.jwks) {
      this.jwks = jwksClient({ jwksUri: `https://${domain}/.well-known/jwks.json` });
    }
    const key = await this.jwks.getSigningKey(decoded.header.kid);
    return key.getPublicKey();
  }
}
