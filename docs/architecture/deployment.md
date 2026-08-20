# Deployment Architecture

**Status: designed, not deployed.** Part 33 (Azure Deployment) was
explicitly deferred at the user's direction. Everything in this document
describes the intended topology as written into `infrastructure/azure/`
and `.github/workflows/deploy.yml` — none of it has been applied against a
real Azure subscription, and the Bicep was never even syntax-checked (no
`az`/`bicep` CLI was available in this build environment).

## Intended topology

```mermaid
flowchart TD
    GH["GitHub Actions: deploy.yml"] -->|build + push| ACR[("Azure Container Registry")]
    GH -->|az deployment group create| RG["Resource Group\n(per environment: staging/production)"]
    RG --> Env["Container Apps Environment"]
    Env --> ApiApp["Container App: edubell-api\n(external ingress, port 3000)"]
    Env --> WorkerApp["Container App: edubell-worker\n(internal only, KEDA-scaled\non document.scan.requested depth)"]
    ACR --> ApiApp
    ACR --> WorkerApp
    ApiApp --> SB["Azure Service Bus\n(4 pipeline queues)"]
    WorkerApp --> SB
    ApiApp --> Supabase[("Supabase Postgres\n(external, not provisioned here)")]
    ApiApp --> R2[("Cloudflare R2\n(external, not provisioned here)")]
    Env --> LA["Log Analytics Workspace"]
```

## Bicep structure (Decision D8)

- `infrastructure/azure/acr.bicep` — one-time bootstrap, run manually
  (not part of the CI deploy path): a single Azure Container Registry
  shared across environments.
- `infrastructure/azure/main.bicep` — everything else, parameterized by
  `environmentName` (`staging`|`production`) so both share one resource
  group without name collisions: Log Analytics, a Service Bus namespace +
  the 4 pipeline queues, a Container Apps Environment, and two Container
  Apps (api, worker).
- `infrastructure/azure/{staging,production}.bicepparam` — developer-facing
  convenience for a manual `az deployment group create`; CI never uses
  these files, passing every parameter inline from GitHub Environment
  secrets instead, so staging's and production's real secret values are
  never in the same place at once (spec §60).

Bicep over Terraform: Azure-native, no separate state file to
manage/lock — `az deployment group create` is the only tool needed, and
the template is safely re-runnable (every resource declaration is a
desired-state assertion).

## Environments and secret separation (spec §60)

`development` (local docker-compose), `staging`, `production` — the latter
two as GitHub Environments, each with its own `secrets.*` values
(`AZURE_CREDENTIALS`, `ACR_LOGIN_SERVER`/`ACR_USERNAME`/`ACR_PASSWORD`,
`DATABASE_URL`, `ADMIN_ALLOWED_EMAILS`, `CORS_ALLOWED_ORIGINS`, and
`JWT_DEV_SECRET` for staging only — production's `AUTH_MODE` is hardcoded
to `auth0` in `main.bicep`, so that secret is never actually used there).
Production requires a GitHub Environment protection rule (configured in
repo Settings, not expressible in the workflow YAML itself) — merging to
`main` deploys to staging automatically but pauses for manual approval
before production.

## Scaling, health checks, rollback

The API Container App scales on concurrent HTTP requests; the worker scales
on Service Bus queue depth via a KEDA `azure-servicebus` custom rule — the
one piece of intentional independent horizontal scaling (API load and
document-processing load have very different shapes). Both apps support
`minReplicas: 0` for staging (scale-to-zero cost savings) and `>=1` for
production (avoid a cold-start hit on real traffic). Rollback is Container
Apps' native revision model — a bad deploy is a matter of routing traffic
back to the previous revision, not a Bicep re-run. None of this has been
exercised against real traffic.

## Known bug blocking a real deploy

`apps/api/Dockerfile`'s final build step (`prisma generate` against the
`pnpm deploy`-pruned output) fails to resolve `@prisma/client` from within
`node_modules/@edubell/database`, despite the package genuinely being
present in that pruned tree — an unresolved pnpm-virtual-store/Prisma CLI
path-resolution quirk. The build succeeds through every step before that.
This is the concrete next thing to fix before Part 33 can actually run.
