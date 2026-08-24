# MVP Scope

This is what's actually built (see the root README's §37 build log for the
part-by-part history) versus what's explicitly deferred to Phase 2
(`docs/product/roadmap-phase2.md`).

## In scope, built and verified

- **Auth**: phone+email shared-OTP login (single identifier, either
  channel's code works) and "Continue with Google", both landing on the
  same Auth0-issued-session path.
- **Accounts/children**: profile CRUD, child CRUD, strictly self-scoped.
- **Schools**: minimal reference data, never drives business logic.
- **Manual events**: constrained "Add Academic Event" flow with a fixed
  academic-category gate; full edit/delete with an append-only change
  history.
- **Document pipeline**: upload (PDF/JPEG/PNG/HEIC/HEIF/WebP) → real
  content validation → quarantine → malware scan (ClamAV) → normalize →
  OCR (PaddleOCR, text-first with a vision-LLM fallback) → AI
  classification/extraction (Claude, schema-constrained) → deterministic
  business rules (child-matching, confidence scoring) → auto-accepted or
  review-flagged events, always traceable to their source document.
- **Review UX**: a "here's what we found" screen to confirm/edit/remove
  extracted candidates.
- **Notifications**: push reminders ahead of each event, an opt-in weekly
  WhatsApp+email summary (deterministic message, never AI-generated),
  per-account/per-channel preferences.
- **Privacy/consent**: technical consent-tracking foundation (not legal
  policy authorship), full account/data deletion.
- **Admin**: a one-page aggregate (de-identified) metrics dashboard, gated
  by an email allowlist riding the same login every parent uses.
- **Hardening**: rate limiting (general + tightened on the OTP/upload
  routes), configurable CORS, a sanitized global error format, a real
  authorization re-audit, dependency-vulnerability scanning.
- **Testing**: 245 apps/api unit tests, 65 Python worker tests, a 24-test
  end-to-end suite covering all 19 spec-named critical flows against real
  Postgres.
- **CI**: GitHub Actions PR checks (lint/typecheck/build/unit/e2e/security
  scan) and a merge/deploy workflow — written and locally validated, never
  run against real GitHub Actions infrastructure in this build.

## In scope, not yet done

- **Azure deployment** (Part 33) — Bicep IaC and a production Docker image
  were written but never deployed or fully debugged (one known bug in the
  API image's final build step) — explicitly deferred at the user's
  direction.
- **Final launch-readiness review** (Part 35) — the full manual
  16-screen/19-flow/Business-Rules-1-15 walkthrough was never performed —
  also explicitly deferred.
- Auth0's real Resource-Owner-Password-Grant path is code-complete and
  unit-tested against a simulated JWKS, but never exercised against a live
  Auth0 tenant (no tenant was provisioned for this build).
- Real-vendor implementations of every provider abstraction (Cloudflare
  R2, Azure Service Bus, FCM/APNs, WhatsApp Business API, real OTP/email
  SMS vendors) are code-complete and credential-gated but never exercised
  against the real vendor — "mock everything for now" was a standing
  project decision throughout, not a shortcut left unfinished.

## Explicitly out of scope for MVP

See `docs/product/roadmap-phase2.md` — WhatsApp/email document ingestion,
calendar sync, multilingual UI, multi-guardian accounts UI, school
integrations, AI-learning-from-corrections, and an analytics warehouse are
all designed-for (extension points exist in the schema/architecture) but
deliberately not built now.
