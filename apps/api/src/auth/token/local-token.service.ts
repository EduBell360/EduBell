import { Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { randomUUID } from "node:crypto";
import { AppConfigService } from "../../config/app-config.service";
import type { IssuedTokens, RefreshedTokens, TokenClaims } from "./token.types";

const REFRESH_TOKEN_TYPE = "refresh";

/// Dev-only session-token issuer (user decision: mock everything for now;
/// AUTH_MODE=local must never run in production — enforced in
/// AppModule/main.ts bootstrap, mirroring MockOTPProvider's own guard).
/// Signs plain HS256 JWTs with a shared dev secret so the entire auth flow
/// — and everything built on top of it in later parts — is fully
/// exercisable without an Auth0 tenant.
@Injectable()
export class LocalTokenService {
  private readonly jwt = new JwtService();

  constructor(private readonly config: AppConfigService) {}

  async issueTokens(phoneNumber: string, existingExternalUserId?: string): Promise<IssuedTokens> {
    const externalUserId = existingExternalUserId ?? `local|${randomUUID()}`;
    const expiresIn = this.config.get("JWT_ACCESS_TOKEN_TTL_SECONDS");
    const refreshExpiresIn = this.config.get("JWT_REFRESH_TOKEN_TTL_SECONDS");
    const secret = this.config.get("JWT_DEV_SECRET");

    const accessToken = await this.jwt.signAsync(
      { sub: externalUserId, phoneNumber } satisfies TokenClaims,
      { secret, expiresIn },
    );
    const refreshToken = await this.jwt.signAsync(
      { sub: externalUserId, phoneNumber, type: REFRESH_TOKEN_TYPE } satisfies TokenClaims,
      { secret, expiresIn: refreshExpiresIn },
    );

    return { externalUserId, accessToken, refreshToken, expiresIn };
  }

  async verifyAccessToken(token: string): Promise<TokenClaims> {
    try {
      return await this.jwt.verifyAsync<TokenClaims>(token, { secret: this.config.get("JWT_DEV_SECRET") });
    } catch {
      throw new UnauthorizedException("Invalid or expired session.");
    }
  }

  async refreshTokens(refreshToken: string): Promise<RefreshedTokens> {
    let claims: TokenClaims;
    try {
      claims = await this.jwt.verifyAsync<TokenClaims>(refreshToken, { secret: this.config.get("JWT_DEV_SECRET") });
    } catch {
      throw new UnauthorizedException("Invalid or expired refresh token.");
    }
    if (claims.type !== REFRESH_TOKEN_TYPE) {
      throw new UnauthorizedException("Not a refresh token.");
    }
    const { accessToken, refreshToken: nextRefreshToken, expiresIn } = await this.issueTokens(
      claims.phoneNumber,
      claims.sub,
    );
    return { accessToken, refreshToken: nextRefreshToken, expiresIn };
  }
}
