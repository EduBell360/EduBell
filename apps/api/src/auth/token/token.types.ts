/// Claims every issued access token carries, regardless of AUTH_MODE. `sub`
/// always equals accounts.auth0UserId — in "auth0" mode that's the real
/// Auth0 user_id; in "local" mode it's a synthesized `local|<uuid>` value
/// (see LocalTokenService). Either way, JwtAuthGuard looks accounts up by
/// this single field, never branching on AUTH_MODE itself.
export interface TokenClaims {
  sub: string;
  phoneNumber: string;
  [key: string]: unknown;
}

export interface IssuedTokens {
  externalUserId: string;
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface RefreshedTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}
