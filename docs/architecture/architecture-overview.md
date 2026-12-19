# Architecture Overview

See the root README's §5-12 for the narrative summary and diagrams. This
document goes one level deeper on the two decisions that shape everything
else: the provider-abstraction layer, and the worker/API boundary.

## System context

Four independently deployable pieces:

- **The mobile app** ([EduBell-Mobile](https://github.com/EduBell360/EduBell-Mobile)) —
  the only thing a parent ever installs. Expo Router,
  16 screens, all wired to the real API.
- **`apps/api`** — one NestJS monolith, 15 feature modules. Owns
  Postgres, is the only thing that ever writes an `Event` row, and is the
  sole authority on what "the current state" of a parent's data is.
- **`apps/document-worker`** — a separate Python deployable with **no
  database access at all** (Decision D4). Talks to the API only via a
  queue and shared object storage.
- **The admin SPA** — a separate Vite SPA (Decision D9), so admin
  auth/role logic never ships inside the public mobile app-store binary.
  Extracted to its own repo, [EduBell-Admin](https://github.com/vidhi1210/EduBell-Admin),
  on 2026-08-24, so it deploys and versions independently of this monorepo.

## The provider-abstraction layer

Every external dependency — storage, queue, OTP delivery, email, WhatsApp,
push, AI, OCR — is a small TypeScript/Python interface bound via a DI
token (`Symbol` on the Node side, `Protocol`/ABC on the Python side), with
two implementations: a working dev/mock one (console logging, local disk,
in-process queue, a fixture that returns canned data) and a
credential-gated real-vendor one that asserts its required env vars at
construction and throws rather than silently no-opping if they're unset.
Which implementation is active is a single `*_PROVIDER` env var, read once
at boot via a `useFactory` in `providers.module.ts` (Node) or a small
`factory.py` (Python) — feature code only ever depends on the interface,
never the concrete class, so a new vendor is a new file plus one line in a
factory, not a change scattered across the codebase.

This is why the entire product runs today with **zero live vendor
accounts**: every provider defaults to its mock/local implementation, and
the two genuinely "real" integrations built so far (Auth0, in the sense
that `AUTH_MODE=local` is what's actually exercised; Claude, similarly
defaulting to `null`/`fixture` in tests) are opt-in via env var, not a
prerequisite to running or testing the app.

## Request lifecycle — a typical authenticated read

```mermaid
sequenceDiagram
    participant Client as Mobile/Admin
    participant Guard as JwtAuthGuard (global)
    participant Ctrl as Controller
    participant Svc as Service
    participant DB as Postgres

    Client->>Guard: GET /children (Authorization: Bearer <token>)
    Guard->>Guard: verify token, resolve Account by sub claim
    Guard-->>Ctrl: request.account attached (or 401)
    Ctrl->>Svc: findAllForAccount(account.id)
    Svc->>DB: WHERE accountId = :id AND deletedAt IS NULL
    DB-->>Svc: rows
    Svc-->>Ctrl: response DTOs (never raw entities)
    Ctrl-->>Client: 200 [...]
```

A write follows the same shape, plus (for `Event`) an
`EventHistoryService.record()` call and (for anything document-sourced) the
async queue round trip described in `docs/architecture/document-processing.md`.

## Deployment topology (designed, Part 33 undeployed)

Azure Container Apps hosting two Container Apps (`api`, `document-worker`)
behind one Container Apps Environment, an Azure Service Bus namespace with
the four pipeline queues, and Log Analytics for both apps' logs — see
`infrastructure/azure/main.bicep`. The database (Supabase Postgres) and
object storage (Cloudflare R2) are both external managed services, never
provisioned by this Bicep. None of this has been deployed or even
syntax-checked in this build — see `docs/architecture/deployment.md`.
