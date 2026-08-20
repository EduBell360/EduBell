# Security Model

See `docs/architecture/security.md` for the full authentication/
authorization/upload-security narrative and sequence diagram. This
document is the checklist-shaped complement: what's in place, and where
each spec Business Rule is actually enforced in code.

## Threat model summary

EduBell's primary asset is **children's academic schedule data** attached
to identifiable parent accounts — not financial data, not health data, but
still information a parent would reasonably expect kept private to their
own account. The main threats designed against:

1. **Cross-account data exposure** — one parent seeing another's children,
   events, or documents. Mitigated structurally (every query scoped by a
   server-resolved `accountId`, Business Rule 14) rather than by an
   after-the-fact filter.
2. **Untrusted file uploads** — a malicious or malformed file reaching
   storage, the OCR/AI pipeline, or another parent's device. Mitigated by
   real content validation (never trusting a declared MIME type/extension)
   plus a real malware scan before a file leaves quarantine.
3. **OTP/account-takeover** — guessing a verification code, or spamming a
   phone/email with unwanted codes. Mitigated by a bcrypt-hashed code with
   a short TTL and an attempt lockout, plus a tight per-route rate limit on
   the two endpoints that dispatch a real code.
4. **Unauthorized admin access** — a parent (or anyone) reaching
   aggregate/de-identified operational metrics. Mitigated by a second,
   separately-authorized guard on top of the normal session check.
5. **Secret/credential leakage** — via logs, error responses, or committed
   config. Mitigated by mandatory log redaction, a sanitized global error
   filter, and `.env`/`.env.*` gitignored with only `.env.example`
   (descriptions, no real values) committed.

## Controls checklist

| Control | Where |
|---|---|
| TLS in transit | Terminated at Azure Container Apps' ingress (Part 33, undeployed) |
| Helmet security headers | `apps/api/src/bootstrap.ts` (`configureApp`, shared by `main.ts` and the e2e test harness) |
| CORS allowlist | `configureApp` + `CORS_ALLOWED_ORIGINS`, required in production |
| Input validation | Global `ValidationPipe({whitelist, forbidNonWhitelisted, transform})` — every DTO field is validated, unknown fields rejected |
| Output shaping | Every controller returns a hand-authored response DTO, never a raw Prisma entity |
| Error sanitization | `HttpExceptionFilter` — generic message + status only; full detail goes to server-side logs, never the response body |
| Session auth | `JwtAuthGuard` as a global `APP_GUARD`, secure-by-default (`@Public()` opt-out) |
| Admin auth | `AdminGuard`, layered on top, email-allowlist based |
| Rate limiting | Global `ThrottlerGuard` + tighter per-route limits on OTP request/verify and document upload |
| Untrusted file handling | `DocumentValidationService` (magic bytes, extension match, size, page count/dimensions) + async ClamAV scan |
| Secrets never logged | `@edubell/logging`'s `REDACTED_PATHS` (OTP codes, tokens, passwords, phone numbers) |
| Dependency scanning | `pnpm audit --prod` in CI (informational; see Part 30's findings below) |
| Secret scanning | `gitleaks` in CI |

## Business Rules → enforcing code

(Grep "Business Rule N" in the codebase for every reference — this is a
pointer, not an exhaustive restatement.)

- **BR1** (every event belongs to exactly one child) — `Event.childId` is a
  required, cascading FK; enforced at the database level.
- **BR5** (AI is never the final authority) — `BusinessRulesService` is the
  only place a candidate becomes an `Event` row; the worker has no DB
  access at all (Decision D4).
- **BR6** (parents can edit system-generated events) — `UpdateEventDto`
  validates `eventType` against the full `EventType` enum, not the
  manual-entry-only subset `CreateEventDto` restricts to.
- **BR7** (append-only change history) — `EventHistoryService.record()`,
  called from every mutation path, including the Part 23 confirm-review
  action.
- **BR9** (manual entry restricted to a fixed academic category set) —
  `@IsAcademicEventType()` on `CreateEventDto`.
- **BR14** (never trust a client-supplied ownership id) — every service
  method takes the caller's `accountId` as an explicit first argument
  resolved server-side by `JwtAuthGuard`/`@CurrentAccount()`; a
  cross-account lookup throws `NotFoundException`, never
  `ForbiddenException`, so an id's existence under someone else's account
  is never confirmed.

## Part 30 dependency-scan findings

`pnpm audit --prod` found 50 vulnerabilities, all transitive. One was
independently fixable without a framework major bump: `multer`'s DoS
advisory, pulled in via `@nestjs/platform-express`, fixed by bumping that
package within its already-declared `^10.4.4` semver range (resolving
`multer` 1.x → 2.0.2), verified by the full upload flow still passing.
Down to 47 after that fix — the remainder are all pinned inside NestJS's
own dependency tree (express/body-parser/qs), bcrypt's build-time
`node-pre-gyp` installer, or Expo/React Native's dependency tree, and would
require a framework major-version bump to resolve, which was judged out of
scope for a hardening pass.
