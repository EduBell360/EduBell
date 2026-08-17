# Security Architecture

## Authentication flow (spec §11, Decision D1)

Parent registration/login is phone number + OTP. Two concerns that spec §11
mandates together — "use Auth0, no custom auth" and a code-level,
vendor-swappable `OTPProvider` — are deliberately kept separate:

1. **OTP challenge/response is entirely ours** (`OtpChallengeService`). We
   generate a cryptographically uniform 6-digit code (`crypto.randomInt`),
   bcrypt-hash it, and store only the hash + TTL + attempt count in
   `otp_challenges` — the raw code is never persisted, never logged (see
   "Never-log list" below), and lives in memory only long enough to hash it
   and hand it to `OTPProvider.sendOTP()`. Verification enforces expiry,
   single-use (`consumedAt`), and a configurable max-attempt lockout
   (`OTP_MAX_ATTEMPTS`), and always returns the same generic
   "Invalid or expired code." message regardless of which case failed — a
   caller can't distinguish "wrong code" from "no account exists" from
   "too many attempts" from the error alone.
2. **Auth0 is the sole session-token issuer/verifier** once OTP verification
   succeeds (`AuthTokenService` → `Auth0ManagementClient` in `AUTH_MODE=auth0`).
   This is where the genuinely tricky part lives: Auth0 Database connections
   don't have a native "phone number" identity for
   Resource-Owner-Password-Grant, so each phone number maps to a synthetic
   email (`phone-<digits>@auth.edubell.internal`). On every successful OTP
   verification we mint a fresh random password via the Management API
   (create the Auth0 user on first login, reset the password on every
   subsequent login) and immediately exchange it via ROPG for a real,
   Auth0-issued RS256 access token — the same shape of token
   `JwtAuthGuard` verifies on every request via Auth0's published JWKS.
   We never persist that password ourselves; knowing it for longer than
   the single request would defeat "the OTP is the credential."

   **One-time manual setup this requires once a tenant exists**: the
   `AUTH0_CLIENT_ID` application must have the **"Password" grant type**
   enabled (Auth0 Dashboard → Applications → *App* → Advanced Settings →
   Grant Types), and the M2M application needs `read:users`, `create:users`,
   `update:users` scopes on the Management API. This is untested against a
   live tenant (user decision: mock everything for now) — code-complete and
   inert until `AUTH0_*` env vars are set, same pattern as
   `CloudflareR2Provider`/`ClaudeProvider`. The JWKS-verification half
   (`Auth0ManagementClient.verifyAccessToken`) *is* fully unit-tested,
   using a self-generated RSA keypair standing in for Auth0's real signing
   key — see `auth0-management.client.spec.ts`.
3. **`AUTH_MODE=local`** (the default, and the only mode exercised so far)
   is a dev-only escape hatch: `LocalTokenService` signs plain HS256 JWTs
   with `JWT_DEV_SECRET`, using a synthesized `local|<uuid>` value in place
   of a real Auth0 `user_id`. This is what every other Part 5+ feature is
   built and tested against. **It can never run in production** —
   `packages/config`'s env schema refuses to validate `NODE_ENV=production`
   with `AUTH_MODE=local` (or `OTP_PROVIDER=mock`) at all, so a
   misconfigured production deploy fails at boot, not silently.

```mermaid
sequenceDiagram
    participant Mobile
    participant API as NestJS API
    participant OTP as OtpChallengeService
    participant Token as AuthTokenService
    participant Auth0
    participant DB as Postgres

    Mobile->>API: POST /auth/otp/request {phoneNumber}
    API->>OTP: requestChallenge(phoneNumber)
    OTP->>DB: INSERT otp_challenges (bcrypt hash, TTL)
    OTP->>OTP: OTPProvider.sendOTP() (mock logs / real SMS vendor)
    API-->>Mobile: 202 OTP_SENT

    Mobile->>API: POST /auth/otp/verify {phoneNumber, code}
    API->>OTP: verifyChallenge(phoneNumber, code)
    OTP->>DB: find unconsumed, unexpired challenge; bcrypt.compare
    OTP-->>API: OK (marks consumedAt)
    API->>Token: authenticate(phoneNumber, existingAuth0UserId?)
    alt AUTH_MODE=auth0
        Token->>Auth0: get-or-create user (synthetic email) + reset password
        Token->>Auth0: ROPG token exchange
        Auth0-->>Token: real Auth0 access/refresh token (RS256)
    else AUTH_MODE=local (dev default)
        Token->>Token: sign HS256 JWT with JWT_DEV_SECRET
    end
    API->>DB: get-or-create Account + AccountMember
    API-->>Mobile: {accessToken, refreshToken, expiresIn}

    Mobile->>API: GET /children (Authorization: Bearer <token>)
    API->>Token: verifyAccessToken(token)
    Token-->>API: claims {sub, phoneNumber}
    API->>DB: find Account by auth0UserId = claims.sub
    API-->>Mobile: request.account attached; route proceeds
```

## Authorization model (spec §48, Business Rule 14)

`JwtAuthGuard` is registered globally (`APP_GUARD` in `app.module.ts`) —
every route requires a valid session **by default**; a route opts out
explicitly via `@Public()` (currently only the three `/auth/*` endpoints).
The guard never trusts a client-supplied account ID: it resolves the
account server-side from the verified token's `sub` claim and attaches it
to `request.account`, which every downstream controller/service must use
via `@CurrentAccount()` — never an ID pulled from the request body/params.
A soft-deleted account (`status = 'DELETED'` or `deletedAt` set) is
rejected even with an otherwise-valid token.

Admin/analytics endpoints currently sit under this same parent-session
guard as an interim placeholder — spec §45/§48 require admin access to be
**separately** authorized, which Part 29 replaces this with.

## Never-log list (spec §52)

Enforced two ways:
1. `@edubell/logging`'s redaction rules (`REDACTED_PATHS`) blanket-censor
   `otp`, `code`, `token`, `password`, `phoneNumber`, etc. wherever they
   appear in any structured log call.
2. `MockOTPProvider` deliberately bypasses the structured logger entirely
   for its one sanctioned "print the code because there's no real SMS
   vendor in dev" line, and always masks the phone number
   (`maskPhoneNumber` — only the last 2 digits visible) even there.

## Upload security pipeline

Documented fully once Part 15 (document upload) lands — see
`docs/architecture/document-processing.md`.
