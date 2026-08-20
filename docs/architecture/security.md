# Security Architecture

## Authentication flow (spec §11, Decision D1)

Parent registration/login is a **smart, shared-OTP, single-identifier**
flow (reworked from an earlier two-independent-codes design — see the
Parts 25-27/29 entries in the root README's §37 build log for that
history). Three concerns are kept deliberately separate:

1. **Single-identifier login, resolved server-side.** A parent types just
   one thing — phone number *or* email — into `RequestOtpDto`.
   `AuthService.resolveIdentifiers()` looks up the other side from an
   existing account when only one is given; if both are given (first-time
   signup, or an explicit returning parent) they're used as-is. No account
   found for a single identifier → `NEEDS_SECOND_IDENTIFIER` tells the
   client which field to ask for next, rather than guessing or erroring.
2. **OTP challenge/response is entirely ours** (`OtpChallengeService`). One
   cryptographically uniform 6-digit code (`crypto.randomInt`) is generated
   per login attempt and delivered via **both** channels at once
   (`requestSharedChallenge` — SMS to the phone, email to the address);
   either channel's copy verifies it (`verifySharedChallenge`), so a parent
   only needs to check whichever inbox/phone they actually have on hand.
   Two `OtpChallenge` rows are stored (one per channel, scoped by
   `(identifier, channel)`) but share the same bcrypt hash — only the hash
   + TTL + attempt count is ever persisted, never the raw code, which lives
   in memory only long enough to hash it and hand it to the two delivery
   providers. Verification enforces expiry, single-use (`consumedAt`, both
   rows consumed together on success so the other channel's copy can't be
   replayed later), and a configurable max-attempt lockout
   (`OTP_MAX_ATTEMPTS`), and always returns the same generic
   "Invalid or expired code." message regardless of which case failed.
3. **"Continue with Google"** (`loginWithGoogle`/`completeGoogleSignup`,
   via Auth0's Universal Login, `connection=google-oauth2`) is a second,
   independent entry point that still lands on the exact same
   account/token-issuance path once verified. Google/Auth0 already proved
   the email; a returning account (looked up by that email) signs in
   immediately. A never-seen email can't create an Account yet — it still
   needs a phone number (Decision D1: phone remains Auth0's identity key)
   — so this returns a short-lived (10 min), server-signed ticket carrying
   the verified email instead of creating anything; `completeGoogleSignup`
   verifies that ticket and creates the account once a phone number is
   supplied, so a client can never assert an email Google didn't actually verify.
4. **Auth0 is the sole session-token issuer/verifier** once either path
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
5. **`AUTH_MODE=local`** (the default, and the only mode exercised so far)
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

    Mobile->>API: POST /auth/otp/request {phoneNumber} (or {email})
    API->>DB: resolveIdentifiers() — look up the other side if only one given
    alt no account matched
        API-->>Mobile: 202 NEEDS_SECOND_IDENTIFIER
    end
    API->>OTP: requestSharedChallenge(phoneNumber, email)
    OTP->>DB: INSERT 2x otp_challenges (same bcrypt hash, one per channel)
    OTP->>OTP: OTPProvider.sendOTP() + EmailProvider.sendMessage() (both fire)
    API-->>Mobile: 202 OTP_SENT

    Mobile->>API: POST /auth/otp/verify {phoneNumber, email, code}
    API->>OTP: verifySharedChallenge(phoneNumber, email, code)
    OTP->>DB: find either unconsumed/unexpired row; bcrypt.compare
    OTP-->>API: OK (consumes both rows together)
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

Admin/analytics endpoints (`AdminController`, `AnalyticsController`,
`SchoolsController.create`) carry a second guard, `AdminGuard`, layered
via `@UseGuards()` on top of the global `JwtAuthGuard` — satisfying spec
§45/§48's "admin access must be separately authorized" (Part 29) without a
second login system: an admin signs in through the exact same phone+email
OTP/Google flow every parent uses, and `AdminGuard` just checks the
resolved session's email against a comma-separated `ADMIN_ALLOWED_EMAILS`
allowlist (unset/empty means nobody, never everybody).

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

Full detail: `docs/architecture/document-processing.md`. Summary:
`DocumentValidationService` never trusts the client-supplied MIME type or
filename extension — every check runs against the file's actual bytes,
before anything touches storage or the database: size ceiling, a
hand-rolled magic-byte signature check (`magic-byte-detector.ts` — a small
in-repo detector rather than a third-party sniffing library, since the
obvious npm choice, `file-type`, is ESM-only and doesn't interoperate
cleanly with this project's CommonJS/ts-jest toolchain), a
filename-extension-matches-detected-content check, and format-specific
checks (PDF page count via `pdf-lib`, image dimensions via `image-size`).
A file that fails any check is rejected before it's ever written anywhere.
Malware scanning itself (real ClamAV `INSTREAM`) happens asynchronously in
the Python worker, never inline on the upload request.

## Rate limiting & abuse prevention (Part 30)

Global `ThrottlerGuard` (`RATE_LIMIT_TTL`/`RATE_LIMIT_MAX`, default
20 requests/60s) applies to every route. Two routes carry a tighter
override on top of that: `POST /auth/otp/request` (3/min) and
`POST /auth/otp/verify` (10/min) — the only unauthenticated routes that
dispatch a real SMS/email per call, so they're the one place a stranger
with no account can cheaply cost this app real vendor spend or spam a
phone number/inbox they don't own. `POST /documents` also carries its own
tighter limit (10/min) since an upload is comparatively expensive (storage
write + triggers the async scan/OCR/AI pipeline).

## CORS (Part 30)

`CORS_ALLOWED_ORIGINS` (comma-separated) is optional in development/test
(reflects any origin — needed for Expo Go's and the admin SPA's dev
server's unpredictable local origins) but the env schema refuses to boot
with `NODE_ENV=production` and this unset, so a production deployment can
never silently end up wide open.

## Authorization re-audit finding (Part 30)

A full grep of every controller for `@Public()`/`@CurrentAccount()`/
`@UseGuards()` coverage found one real gap: `POST /schools` had no guard
beyond the global session check, letting any signed-in parent write to the
shared schools reference table (spec §14 — school data is deliberately
minimal shared reference data and never drives business logic, but it's
still shared, unscoped state no single parent should be able to pollute).
Fixed with `AdminGuard`; `GET /schools` intentionally stays open to any
parent, since it's non-PII data with no "owner" to scope by.
