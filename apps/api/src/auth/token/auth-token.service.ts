import { Injectable } from "@nestjs/common";
import { AppConfigService } from "../../config/app-config.service";
import { Auth0ManagementClient } from "./auth0-management.client";
import { LocalTokenService } from "./local-token.service";
import type { IssuedTokens, RefreshedTokens, TokenClaims } from "./token.types";

/// Single entry point AuthService/JwtAuthGuard use, regardless of AUTH_MODE
/// (Decision D1). Neither caller needs to know or care whether a session
/// came from Auth0 or the local dev signer — both return the same shape.
@Injectable()
export class AuthTokenService {
  constructor(
    private readonly config: AppConfigService,
    private readonly localToken: LocalTokenService,
    private readonly auth0: Auth0ManagementClient,
  ) {}

  /// Called once, right after OTP verification succeeds. `existingExternalUserId`
  /// (accounts.auth0UserId) is passed for an existing account so local mode's
  /// synthesized ID stays stable across logins — auth0 mode ignores it since
  /// Auth0 always tells us the real user_id via findUserByEmail/createUser.
  async authenticate(phoneNumber: string, existingExternalUserId?: string): Promise<IssuedTokens> {
    if (this.config.get("AUTH_MODE") === "auth0") {
      return this.auth0.authenticate(phoneNumber);
    }
    return this.localToken.issueTokens(phoneNumber, existingExternalUserId);
  }

  async verifyAccessToken(token: string): Promise<TokenClaims> {
    if (this.config.get("AUTH_MODE") === "auth0") {
      return this.auth0.verifyAccessToken(token);
    }
    return this.localToken.verifyAccessToken(token);
  }

  async refreshTokens(refreshToken: string): Promise<RefreshedTokens> {
    if (this.config.get("AUTH_MODE") === "auth0") {
      return this.auth0.refreshTokens(refreshToken);
    }
    return this.localToken.refreshTokens(refreshToken);
  }
}
