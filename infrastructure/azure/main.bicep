// EduBell — Azure Container Apps deployment (Part 33, Decision D8).
//
// Bicep chosen over Terraform (spec §63/Decision D8): Azure-native, no
// separate state file to manage/lock — `az deployment group create` is
// the only tool needed, and this template is safely re-runnable
// (idempotent — every resource declaration is a desired-state assertion,
// not an imperative step).
//
// Scope deliberately excludes the database (spec §49: "Use Supabase
// PostgreSQL" — a managed service outside Azure; `databaseUrl` below is
// its connection string, supplied as a secret, never provisioned here)
// and ClamAV (spec §18 malware scanning is the document-worker's own
// concern; running clamd as a sidecar/second container in the worker's
// Container App is a documented follow-up, not wired here yet).
//
// Deployed per environment (staging/production) via this file's
// `environmentName`-suffixed resource names, so both can safely share one
// resource group without name collisions — see staging.bicepparam /
// production.bicepparam for the two parameter sets.

@description('Short environment name, used to suffix every resource so staging/production can coexist in one resource group.')
@allowed(['staging', 'production'])
param environmentName string

@description('Azure region for every resource in this deployment.')
param location string = resourceGroup().location

@description('API image tag to deploy. Split from a single imageTag (Phase 8): deploy.yml path-filters the two image builds independently, so each needs to be able to redeploy without forcing a rebuild of the other — "latest" when this deploy run didn\'t touch apps/api or a shared package.')
param apiImageTag string

@description('document-worker image tag to deploy — see apiImageTag\'s comment.')
param workerImageTag string

@description('GitHub username owning the GHCR PAT below (cost-reduction cutover off Azure Container Registry) — used as the registry login username, matching how a PAT is scoped to its owning account\'s packages.')
param ghcrUsername string

@description('GitHub Personal Access Token (read:packages scope) letting Azure Container Apps pull private images from ghcr.io/edubell360 — GHCR has no equivalent of ACR\'s listCredentials(), so this is a plain external credential the user creates on GitHub, not something Azure can mint.')
@secure()
param ghcrPat string

@description('Supabase Postgres connection string (spec §49) — external to this deployment, supplied as a secret.')
@secure()
param databaseUrl string

@description('HS256 signing secret for AUTH_MODE=local. Never set in production (env.schema.ts refuses to boot with AUTH_MODE=local there) — pass a placeholder for the production parameter file; only staging actually uses it.')
@secure()
param jwtSigningSecret string

@description('Azure AI Foundry (kind: AIServices) base endpoint, e.g. https://<resource>.openai.azure.com/ — shared by staging and production, manually provisioned outside this template (see kvSecretFoundryKey\'s comment).')
param azureFoundryEndpoint string

@description('API key for the Azure AI Foundry account above.')
@secure()
param azureFoundryApiKey string

@description('Azure AI Language endpoint for PII detection (PII redaction feature) — the SAME Azure AI Foundry (kind: AIServices) account above also serves this, just via its generic Cognitive Services host (e.g. https://<resource>.cognitiveservices.azure.com) rather than the openai.azure.com host azureFoundryEndpoint uses; verified live before wiring this. Deliberately reuses azureFoundryApiKey as the credential — no second secret to provision. Left empty (the default) until this is confirmed for the real production/staging account — PII_REDACTION_PROVIDER stays "none" until then (see the piiRedactionProvider var), so an empty value is safe, not a broken deploy.')
param azureLanguageEndpoint string = ''

@description('GoDaddy Professional Email mailbox password for support@edubell360.com (Phase 6). Left empty (the default) until the real mailbox password is available as a GitHub secret — EMAIL_PROVIDER stays "console" until then (see the emailProvider var), so an empty value is safe, not a broken deploy.')
@secure()
param smtpPassword string = ''

@description('Firebase service account JSON, base64-encoded (Android/FCM real push delivery, async Inbox feature) — API-only, apps/api\'s NotificationsService is the only push sender. Left empty until a real Firebase project\'s service-account key is available as a GitHub secret — PUSH_PROVIDER stays "console" until either this or apnsKeyId below is set (see the pushProvider var), so an empty value is safe, not a broken deploy. Must be base64, not raw JSON: Firebase\'s downloaded key file is pretty-printed (multi-line), and deploy.yml passes parameters as a flat space-separated "key=value" string to az deployment group create, which cannot parse a multi-line value (confirmed live with apnsPrivateKey below — same fix applied here pre-emptively). Decoded back to JSON once, in kvSecretFcmServiceAccount below.')
@secure()
param fcmServiceAccountJson string = ''

@description('Apple Push Notification key id (iOS real push delivery, async Inbox feature) — Team ID and Key ID are both 10-character alphanumeric strings, indistinguishable by format alone; confirm which is which before setting this and apnsTeamId.')
param apnsKeyId string = ''

@description('Apple Developer Team ID — see apnsKeyId\'s comment.')
param apnsTeamId string = ''

@description('The actual .p8 Auth Key file contents (PEM) issued by Apple, base64-encoded — apnsKeyId/apnsTeamId alone identify the key but cannot sign anything without this. Must be base64, not raw PEM: deploy.yml passes parameters as a flat space-separated "key=value" string to az deployment group create, which chokes on the real newlines in a PEM ("ERROR: Unable to parse parameter: PRIVATE", hit live in staging) — base64 keeps it a single token. Decoded back to PEM once, in kvSecretApnsPrivateKey below.')
@secure()
param apnsPrivateKey string = ''

@description('iOS app bundle identifier APNs delivers to — matches apps/mobile/app.json\'s ios.bundleIdentifier.')
param apnsBundleId string = 'com.edubell.app'

@description('Cloudflare account ID owning the R2 bucket (cost-reduction cutover off Azure Blob Storage — CloudflareR2Provider/R2StorageClient). Not secret by itself (it is visible in R2\'s dashboard URLs), but grouped with the other R2 params for clarity. Left empty (the default) until real R2 credentials exist — STORAGE_PROVIDER stays "azure-blob" until then (see the storageProvider var), so an empty value is safe, not a broken deploy.')
param r2AccountId string = ''

@description('R2 API token\'s Access Key ID.')
@secure()
param r2AccessKeyId string = ''

@description('R2 API token\'s Secret Access Key.')
@secure()
param r2SecretAccessKey string = ''

@description('R2 bucket name.')
param r2BucketName string = ''

@description('R2\'s S3-compatible endpoint for this account, e.g. https://<account-id>.r2.cloudflarestorage.com.')
param r2Endpoint string = ''

@description('Shared secret authenticating the Python worker\'s HTTP calls to apps/api\'s internal queue endpoints (cost-reduction cutover off Azure Service Bus — see InternalWorkerAuthGuard/HttpPollingQueueClient). Required for QUEUE_PROVIDER=postgres to actually work end-to-end: unlike the push/storage credentials elsewhere in this file, an empty value here doesn\'t mean "stays inert" — the worker container fails fast on boot without it, since it has no other way to reach its two worker-bound queues.')
@secure()
param internalWorkerSecret string = ''

@description('Comma-separated admin email allowlist (spec §48) — see AdminGuard.')
param adminAllowedEmails string

@description('Comma-separated CORS-allowed origins — required by env.schema.ts once NODE_ENV=production.')
param corsAllowedOrigins string

@description('Number of API replicas to keep warm at minimum — 0 is fine for staging (scale-to-zero), production should stay >=1 to avoid a cold-start hit on real traffic.')
param apiMinReplicas int = 0

@description('Number of document-worker replicas to keep warm at minimum.')
param workerMinReplicas int = 0

var resourceSuffix = '-${environmentName}'
var nodeEnv = environmentName == 'production' ? 'production' : 'staging'

// GitHub Container Registry, replacing edubellacr.azurecr.io — see
// ghcrUsername/ghcrPat's @description above.
var containerRegistry = 'ghcr.io/edubell360'

// Phase 6 — GoDaddy Professional Email, shared by both environments (one
// real mailbox, not one per environment). Host/user/from aren't secret
// (just the mailbox's own address and GoDaddy's fixed SMTP host), so they're
// plain vars rather than params — only the password needs to come in as a
// secure parameter. EMAIL_PROVIDER flips from the existing 'console' default
// to 'smtp' automatically the moment a real smtpPassword is supplied,
// without another Bicep change.
var smtpHost = 'smtpout.secureserver.net'
var smtpPort = 587
var smtpUser = 'support@edubell360.com'
var emailFromAddress = 'support@edubell360.com'
var emailProvider = empty(smtpPassword) ? 'console' : 'smtp'

// PII redaction (privacy/compliance — redact child/parent PII before either
// OCR text or a low-confidence-scan image reaches the AI provider). Worker-
// only, mirrors emailProvider's exact "stays inert until a real value shows
// up" pattern above.
//
// Temporarily forced to 'none' regardless of azureLanguageEndpoint: confirmed
// live (2026-09-09) that Azure AI Language's default PII categories include
// PersonType (flags ordinary role nouns like "Parents"/"grandparents" — not
// PII) and DateTime (flags the event's own date/time — the exact content
// this app exists to extract), so a real school notice came back so heavily
// blacked out that the AI classifier correctly saw it as gibberish and
// rejected it. Re-enable once azure_language_provider.py passes a
// categories_filter that excludes those two categories.
var piiRedactionProvider = 'none'

// Object storage cost-reduction cutover: Azure Blob Storage has a
// per-environment Storage account cost plus egress fees; Cloudflare R2's
// free tier (10GB, zero egress) covers this app's current scale. Same
// "stays inert until a real value shows up" pattern as pushProvider below —
// flips to 'r2' automatically once real R2 credentials are supplied,
// consumed identically by both apps/api's CloudflareR2Provider and
// apps/document-worker's R2StorageClient (both real implementations, not
// stubs, as of this cutover).
var storageProvider = empty(r2AccessKeyId) ? 'azure-blob' : 'r2'

// Push notifications (async Inbox feature's nudge). API-only — mirrors
// emailProvider's exact "stays inert until a real value shows up" pattern:
// flips from 'console' to 'fcm-apns' automatically once either credential
// set is supplied (Android and iOS are independent delivery paths — see
// FcmApnsPushProvider — so one being configured without the other is a
// valid partial-rollout state, not an error).
var pushProvider = (empty(fcmServiceAccountJson) && empty(apnsKeyId)) ? 'console' : 'fcm-apns'

// Staging-only: this subscription's Central India quota caps Container App
// managedEnvironments at 1 per region (hit for real on production's first
// deploy attempt — "MaxNumberOfRegionalEnvironmentsInSubExceeded"), so
// production reuses staging's environment (see containerAppsEnv below)
// rather than getting its own. Log Analytics is a property of the
// environment resource, not of each Container App, so there is nothing for
// production to attach its own workspace to either — its logs land in this
// same workspace.
resource logAnalytics 'Microsoft.OperationalInsights/workspaces@2023-09-01' = if (environmentName == 'staging') {
  name: 'edubell-logs${resourceSuffix}'
  location: location
  properties: {
    sku: { name: 'PerGB2018' }
    retentionInDays: 30
  }
}

// One Service Bus namespace backs every queue in QUEUE_NAMES
// (apps/api/src/providers/queue/queue-provider.interface.ts) — the exact
// four topics Decision D4's Node<->Python contract already defines.
// Phase 4 — Azure Blob Storage, one account per environment (unlike the
// shared Foundry account, Storage Accounts have generous per-subscription
// quota, so no reason to share). Name must be globally unique, lowercase
// alphanumeric only, <=24 chars — 'edubellst${environmentName}' fits both
// ('edubellststaging'/'edubellstproduction').
resource storageAccount 'Microsoft.Storage/storageAccounts@2023-01-01' = {
  name: 'edubellst${environmentName}'
  location: location
  kind: 'StorageV2'
  sku: { name: 'Standard_LRS' } // cheapest redundancy tier — matches this deployment's cost-conscious design elsewhere
  properties: {
    minimumTlsVersion: 'TLS1_2'
    // Every read/write goes through AzureBlobStorageProvider's account-key
    // SAS URLs (getSignedUrl), never a public container URL — matches how
    // documents are private, per-account data, not public assets.
    allowBlobPublicAccess: false
  }
}

resource storageBlobService 'Microsoft.Storage/storageAccounts/blobServices@2023-01-01' = {
  parent: storageAccount
  name: 'default'
}

resource storageContainer 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-01-01' = {
  parent: storageBlobService
  name: 'documents'
  properties: {
    publicAccess: 'None'
  }
}

// A *user-assigned* identity, not system-assigned — this is the actual fix
// for a real deadlock hit on the first live deploy, not a style choice.
// A system-assigned identity's principalId only exists once its owning
// Container App resource is created, and Container Apps' resource PUT
// blocks until the revision itself starts — but the revision can't start
// without reading its Key Vault secrets, which needs the role assignment,
// which needs the (not-yet-existent) principalId. Circular, and it doesn't
// resolve itself: both apps' first deploy hit "Operation expired" after
// ~20 minutes stuck exactly here. A user-assigned identity is its own
// resource with a stable principalId the instant *it* is created,
// completely decoupled from whether either Container App ever succeeds —
// the role assignment below can run immediately, well before either app
// starts, breaking the cycle entirely. One identity shared by both apps
// (not one each): both only ever need read access to the same Key Vault,
// so there's no real least-privilege boundary between them worth the
// extra resource.
resource appIdentity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: 'edubell-apps-identity${resourceSuffix}'
  location: location
}

// Phase 1c: every app-runtime secret lives here, read back by both
// Container Apps via appIdentity above + a Key Vault Secrets User role
// assignment (below) — never a plain literal `value:` in a Container App
// secret. RBAC-mode authorization (not the legacy access-policy model),
// since it composes with standard role assignments like every other Azure
// resource rather than a vault-specific permissions list.
//
// What still does NOT live here: AZURE_CREDENTIALS/ACR_* — those
// authenticate the deploy pipeline to Azure in the first place, before
// this vault is even reachable, so they stay in GitHub Secrets.
//
// Purge protection is deliberately off while this deployment is still
// being iterated on/torn down repeatedly — turn it on once this is a real,
// stable environment (soft-delete alone already prevents accidental
// permanent loss for 7 days).
resource keyVault 'Microsoft.KeyVault/vaults@2023-07-01' = {
  name: 'edubell-kv${resourceSuffix}'
  location: location
  properties: {
    sku: { family: 'A', name: 'standard' }
    tenantId: subscription().tenantId
    enableRbacAuthorization: true
    enableSoftDelete: true
    softDeleteRetentionInDays: 7
  }
}

resource kvSecretDatabaseUrl 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: keyVault
  name: 'database-url'
  properties: { value: databaseUrl }
}

resource kvSecretJwt 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: keyVault
  name: 'jwt-dev-secret'
  properties: { value: jwtSigningSecret }
}

// Cost-reduction cutover off Azure Container Registry (Basic tier had a
// fixed daily cost) to GitHub Container Registry (free for private images).
// Unlike ACR's password (fetched live via listCredentials()), a GHCR PAT is
// an external credential the user creates on GitHub (Settings → Developer
// settings → Personal access tokens, read:packages scope) — Azure has no
// API to mint one, so it arrives as a plain secure param.
resource kvSecretGhcrPat 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: keyVault
  name: 'ghcr-pat'
  properties: { value: ghcrPat }
}

resource kvSecretFoundryKey 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: keyVault
  name: 'foundry-api-key'
  properties: { value: azureFoundryApiKey }
}

resource kvSecretStorageConnection 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: keyVault
  name: 'storage-connection'
  properties: {
    value: 'DefaultEndpointsProtocol=https;AccountName=${storageAccount.name};AccountKey=${storageAccount.listKeys().keys[0].value};EndpointSuffix=${environment().suffixes.storage}'
  }
}

// Conditional, not unconditional like every other KV secret here: an empty
// string secret VALUE is rejected by Key Vault outright (hit for real on
// production's DATABASE_URL/JWT_DEV_SECRET before those GitHub secrets
// existed — the whole deployment failed, not just this one resource), and
// smtpPassword defaults to '' until the real GoDaddy mailbox password is
// supplied. See emailProvider's own comment for the other half of this —
// apiApp's secrets/env arrays below only reference 'smtp-password' when
// this resource actually exists.
resource kvSecretSmtpPassword 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = if (!empty(smtpPassword)) {
  parent: keyVault
  name: 'smtp-password'
  properties: { value: smtpPassword }
}

// Same conditional pattern as kvSecretSmtpPassword above, for the same
// reason (Key Vault rejects an empty-string secret VALUE outright) — the
// async Inbox feature's push credentials are optional until the user
// actually provisions a Firebase project / Apple Developer key.
resource kvSecretFcmServiceAccount 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = if (!empty(fcmServiceAccountJson)) {
  parent: keyVault
  name: 'fcm-service-account-json'
  // fcmServiceAccountJson arrives here base64-encoded — see its
  // @description above (same reasoning as kvSecretApnsPrivateKey's).
  properties: { value: base64ToString(fcmServiceAccountJson) }
}

resource kvSecretApnsPrivateKey 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = if (!empty(apnsPrivateKey)) {
  parent: keyVault
  name: 'apns-private-key'
  // apnsPrivateKey arrives here base64-encoded (see its @description above)
  // — decoded once, so the Key Vault secret (and everything downstream:
  // the container app's secretRef, the API's APNS_PRIVATE_KEY env var)
  // holds the real multi-line PEM exactly as apps/api expects it.
  properties: { value: base64ToString(apnsPrivateKey) }
}

// Same conditional-presence pattern as kvSecretSmtpPassword — R2 credentials
// are optional until the user actually creates an R2 bucket/token (storage
// cost-reduction cutover). Unlike the push credentials above, both apps
// (api and worker) need these — see sharedSecrets/r2Secret below.
resource kvSecretR2AccessKeyId 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = if (!empty(r2AccessKeyId)) {
  parent: keyVault
  name: 'r2-access-key-id'
  properties: { value: r2AccessKeyId }
}

resource kvSecretR2SecretAccessKey 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = if (!empty(r2AccessKeyId)) {
  parent: keyVault
  name: 'r2-secret-access-key'
  properties: { value: r2SecretAccessKey }
}

// Same conditional-presence pattern as kvSecretSmtpPassword (Key Vault
// rejects an empty-string secret VALUE outright) — but unlike every other
// conditional secret in this file, an unset internalWorkerSecret is NOT a
// safe "stays inert" state once QUEUE_PROVIDER=postgres is active: the
// worker crashes on boot without it. Kept conditional anyway purely to
// satisfy Key Vault's own constraint; in practice this secret is set before
// the queue cutover ever ships.
resource kvSecretInternalWorkerSecret 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = if (!empty(internalWorkerSecret)) {
  parent: keyVault
  name: 'internal-worker-secret'
  properties: { value: internalWorkerSecret }
}

// Azure AI Foundry (Phase 5) — NOT provisioned by this template. First
// attempt was a Bicep-managed `kind: OpenAI` account (edubell-foundry-*),
// but this subscription caps OpenAI-kind S0 accounts at 1 total (a hard
// AccountCount quota, confirmed via `az cognitiveservices usage list` —
// production's deploy failed outright trying to create a second one).
// Replaced with a single `kind: AIServices` account (the modern unified
// Azure AI Foundry resource type, capped at 100 accounts instead of 1)
// created once manually via the Azure AI Foundry portal and shared by both
// staging and production — same reasoning as containerAppsEnv below reusing
// one environment. Its endpoint/key are supplied as parameters rather than
// provisioned here; deployment names ('gpt-4.1-mini' text tier, 'gpt-5-mini'
// vision-fallback tier — same two-tier design and quota-driven model choice
// as the original attempt) already exist on that account and are referenced
// by name below, not as Bicep resources.

// Built-in "Key Vault Secrets User" role — read-only secret access, no
// write/manage/list-other-vaults capability. Least-privilege on purpose:
// the apps only ever need to read the four secrets above.
var keyVaultSecretsUserRoleId = '4633458b-17de-408a-b874-0445c86b69e6'

// Grants appIdentity read access to this vault's secrets. Depends only on
// appIdentity and keyVault — both independent of whether either Container
// App below ever succeeds, which is exactly what breaks the deadlock
// described on appIdentity's own comment above. Runs early, well before
// either app starts.
resource appKvAccess 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(keyVault.id, appIdentity.id, keyVaultSecretsUserRoleId)
  scope: keyVault
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', keyVaultSecretsUserRoleId)
    principalId: appIdentity.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

// Only staging creates a real environment — production reuses it (see
// logAnalytics's comment above for why). Container Apps within one
// environment stay fully independent (own secrets, own scale, own
// ingress), so nothing about staging/production isolation is actually
// weakened by this — it's a shared VNet/logging boundary, not shared app
// state.
resource containerAppsEnvNew 'Microsoft.App/managedEnvironments@2024-03-01' = if (environmentName == 'staging') {
  name: 'edubell-env-staging'
  location: location
  properties: {
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        // Null-forgiving (!): logAnalytics carries the identical
        // `if (environmentName == 'staging')` condition as this resource,
        // so it's always non-null exactly when this branch evaluates —
        // Bicep's analyzer can't prove that correlation across two
        // independent conditional resources, hence the assertion.
        customerId: logAnalytics!.properties.customerId
        sharedKey: logAnalytics!.listKeys().primarySharedKey
      }
    }
  }
}

resource containerAppsEnvExisting 'Microsoft.App/managedEnvironments@2024-03-01' existing = if (environmentName == 'production') {
  name: 'edubell-env-staging'
}

var containerAppsEnvId = environmentName == 'staging' ? containerAppsEnvNew.id : containerAppsEnvExisting.id

// Secrets/env arrays below are built via concat() rather than as flat
// literals so the SMTP entries can be conditionally present — a Container
// App's `secrets:` and `env:` are rejected outright if an env entry's
// secretRef names a secret that isn't declared in `secrets:`, so both must
// omit "smtp-password" together, exactly when kvSecretSmtpPassword itself
// doesn't exist (see that resource's comment).
// R2 credentials are needed by both apps (unlike smtp/fcm/apns, which are
// API-only), so this conditional lives alongside sharedSecrets rather than
// apiSecrets-only.
var r2Secret = !empty(r2AccessKeyId) ? [
  { name: 'r2-access-key-id', keyVaultUrl: '${keyVault.properties.vaultUri}secrets/r2-access-key-id', identity: appIdentity.id }
  { name: 'r2-secret-access-key', keyVaultUrl: '${keyVault.properties.vaultUri}secrets/r2-secret-access-key', identity: appIdentity.id }
] : []
// Needed by both apps — the API verifies it, the worker sends it.
var internalWorkerSecretSecret = !empty(internalWorkerSecret) ? [
  { name: 'internal-worker-secret', keyVaultUrl: '${keyVault.properties.vaultUri}secrets/internal-worker-secret', identity: appIdentity.id }
] : []
var sharedSecrets = concat([
  { name: 'ghcr-pat', keyVaultUrl: '${keyVault.properties.vaultUri}secrets/ghcr-pat', identity: appIdentity.id }
  { name: 'foundry-api-key', keyVaultUrl: '${keyVault.properties.vaultUri}secrets/foundry-api-key', identity: appIdentity.id }
  { name: 'storage-connection', keyVaultUrl: '${keyVault.properties.vaultUri}secrets/storage-connection', identity: appIdentity.id }
], r2Secret, internalWorkerSecretSecret)
var smtpSecret = !empty(smtpPassword) ? [
  { name: 'smtp-password', keyVaultUrl: '${keyVault.properties.vaultUri}secrets/smtp-password', identity: appIdentity.id }
] : []
// Same conditional-presence pattern as smtpSecret — async Inbox feature's push, API-only.
var fcmSecret = !empty(fcmServiceAccountJson) ? [
  { name: 'fcm-service-account-json', keyVaultUrl: '${keyVault.properties.vaultUri}secrets/fcm-service-account-json', identity: appIdentity.id }
] : []
var apnsSecret = !empty(apnsPrivateKey) ? [
  { name: 'apns-private-key', keyVaultUrl: '${keyVault.properties.vaultUri}secrets/apns-private-key', identity: appIdentity.id }
] : []
var apiSecrets = concat(sharedSecrets, [
  { name: 'database-url', keyVaultUrl: '${keyVault.properties.vaultUri}secrets/database-url', identity: appIdentity.id }
  { name: 'jwt-dev-secret', keyVaultUrl: '${keyVault.properties.vaultUri}secrets/jwt-dev-secret', identity: appIdentity.id }
], smtpSecret, fcmSecret, apnsSecret)
// database-url is declared here (Container App secret) purely for the KEDA
// postgresql scale rule's `auth` reference below — Azure's own KEDA
// control-plane polls the queue depth using this connection string, which
// is entirely separate from the worker container's own env vars. Decision
// D4 (the worker's application code has no Postgres access at all) still
// holds: this secret is deliberately never also added to the container's
// `env:` array below, so the worker process itself never sees it.
var workerSecrets = concat(sharedSecrets, [
  { name: 'database-url', keyVaultUrl: '${keyVault.properties.vaultUri}secrets/database-url', identity: appIdentity.id }
])

var emailEnv = concat([
  { name: 'EMAIL_PROVIDER', value: emailProvider }
  { name: 'SMTP_HOST', value: smtpHost }
  { name: 'SMTP_PORT', value: string(smtpPort) }
  { name: 'SMTP_USER', value: smtpUser }
  { name: 'EMAIL_FROM_ADDRESS', value: emailFromAddress }
], !empty(smtpPassword) ? [
  { name: 'SMTP_PASSWORD', secretRef: 'smtp-password' }
] : [])

// Async Inbox feature's push — API-only (apps/api's NotificationsService is the only push
// sender; the worker never touches this). APNS_KEY_ID/APNS_TEAM_ID/
// APNS_BUNDLE_ID aren't secret (only the .p8 key content and the FCM
// service-account JSON are), so they're plain values even when unset.
var pushEnv = concat([
  { name: 'PUSH_PROVIDER', value: pushProvider }
  { name: 'APNS_KEY_ID', value: apnsKeyId }
  { name: 'APNS_TEAM_ID', value: apnsTeamId }
  { name: 'APNS_BUNDLE_ID', value: apnsBundleId }
], !empty(fcmServiceAccountJson) ? [
  { name: 'FCM_SERVICE_ACCOUNT_JSON', secretRef: 'fcm-service-account-json' }
] : [], !empty(apnsPrivateKey) ? [
  { name: 'APNS_PRIVATE_KEY', secretRef: 'apns-private-key' }
] : [])

// Object storage — shared by both apps (unlike emailEnv/pushEnv, which are
// API-only): apps/document-worker reads/writes the same documents apps/api
// does. R2_ACCOUNT_ID/R2_BUCKET_NAME/R2_ENDPOINT aren't secret (only the
// access key pair is), so they're plain values even when unset — same
// pattern as pushEnv's APNS_KEY_ID/APNS_TEAM_ID/APNS_BUNDLE_ID above.
var storageEnv = concat([
  { name: 'STORAGE_PROVIDER', value: storageProvider }
  { name: 'AZURE_STORAGE_CONNECTION_STRING', secretRef: 'storage-connection' }
  { name: 'AZURE_STORAGE_CONTAINER_NAME', value: 'documents' }
], !empty(r2AccessKeyId) ? [
  { name: 'R2_ACCOUNT_ID', value: r2AccountId }
  { name: 'R2_ACCESS_KEY_ID', secretRef: 'r2-access-key-id' }
  { name: 'R2_SECRET_ACCESS_KEY', secretRef: 'r2-secret-access-key' }
  { name: 'R2_BUCKET_NAME', value: r2BucketName }
  { name: 'R2_ENDPOINT', value: r2Endpoint }
] : [])

// Queue (cost-reduction cutover off Azure Service Bus) — shared by both
// apps, same reasoning as storageEnv above. QUEUE_PROVIDER itself is a
// plain unconditional 'postgres' (not gated behind a credential-presence
// var like storageProvider/pushProvider) since Postgres is always
// available here — only the worker's half of this actually depends on
// internalWorkerSecret being set; see that param's own @description for
// why an unset value here isn't a safe "stays inert" fallback the way it
// is for R2/push.
var queueEnv = !empty(internalWorkerSecret) ? [
  { name: 'INTERNAL_WORKER_SECRET', secretRef: 'internal-worker-secret' }
] : []

resource apiApp 'Microsoft.App/containerApps@2024-03-01' = {
  name: 'edubell-api${resourceSuffix}'
  location: location
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: {
      '${appIdentity.id}': {}
    }
  }
  properties: {
    managedEnvironmentId: containerAppsEnvId
    configuration: {
      ingress: {
        external: true
        targetPort: 3000
        transport: 'auto'
      }
      // Key Vault references via appIdentity (see its own comment above
      // for why this must be a user-assigned identity, not
      // system-assigned) — appKvAccess already granted it read access
      // before this app even starts, so there's no first-deploy race here.
      secrets: apiSecrets
      registries: [
        {
          server: 'ghcr.io'
          username: ghcrUsername
          passwordSecretRef: 'ghcr-pat'
        }
      ]
    }
    template: {
      containers: [
        {
          name: 'api'
          image: '${containerRegistry}/edubell-api:${apiImageTag}'
          resources: { cpu: json('0.5'), memory: '1Gi' }
          env: concat([
            { name: 'NODE_ENV', value: nodeEnv }
            { name: 'DATABASE_URL', secretRef: 'database-url' }
            { name: 'AUTH_MODE', value: environmentName == 'production' ? 'auth0' : 'local' }
            { name: 'JWT_DEV_SECRET', secretRef: 'jwt-dev-secret' }
            { name: 'OTP_PROVIDER', value: environmentName == 'production' ? 'http' : 'mock' }
            { name: 'QUEUE_PROVIDER', value: 'postgres' }
            { name: 'ADMIN_ALLOWED_EMAILS', value: adminAllowedEmails }
            { name: 'CORS_ALLOWED_ORIGINS', value: corsAllowedOrigins }
            { name: 'AI_PROVIDER', value: 'azure-foundry' }
            { name: 'AZURE_FOUNDRY_ENDPOINT', value: azureFoundryEndpoint }
            { name: 'AZURE_FOUNDRY_API_KEY', secretRef: 'foundry-api-key' }
            { name: 'AZURE_FOUNDRY_API_VERSION', value: '2024-10-21' }
            { name: 'AZURE_FOUNDRY_DEPLOYMENT', value: 'gpt-4.1-mini' }
          ], emailEnv, pushEnv, storageEnv, queueEnv)
        }
      ]
      scale: {
        minReplicas: apiMinReplicas
        maxReplicas: 5
        rules: [
          {
            name: 'http-scale'
            http: { metadata: { concurrentRequests: '50' } }
          }
        ]
      }
    }
  }
}

resource workerApp 'Microsoft.App/containerApps@2024-03-01' = {
  name: 'edubell-worker${resourceSuffix}'
  location: location
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: {
      '${appIdentity.id}': {}
    }
  }
  properties: {
    managedEnvironmentId: containerAppsEnvId
    configuration: {
      ingress: null // internal queue consumer — spec §24: independently deployable/scalable, never publicly reachable
      // Key Vault references via appIdentity — see apiApp's identical
      // secrets block above for why this must be a user-assigned identity.
      secrets: workerSecrets
      registries: [
        {
          server: 'ghcr.io'
          username: ghcrUsername
          passwordSecretRef: 'ghcr-pat'
        }
      ]
    }
    template: {
      containers: [
        {
          name: 'document-worker'
          image: '${containerRegistry}/edubell-document-worker:${workerImageTag}'
          // Bumped from 1.0/2Gi after a live OOMKilled crash loop (exit 137):
          // the PII-redaction path rasterizes every page, runs PaddleOCR,
          // draws redactions, then base64-encodes images for the vision
          // call, all in one process -- 2Gi wasn't enough headroom for that
          // combined with PaddleOCR/PaddlePaddle's own footprint. Consumption
          // Container Apps cap *total* CPU+memory across every container in
          // the replica at 2.0 vCPU/4Gi (confirmed live -- an earlier 2.0/4Gi
          // attempt here failed deployment outright for exceeding it), so
          // clamav below is shrunk to share that fixed ceiling rather than a
          // number either container actually wants. A first split (1.5/3Gi
          // here, 0.5/1Gi clamav) then OOMKilled clamav instead -- its
          // signature databases alone need ~800Mi-1Gi loaded. Splitting
          // clamav into its own Container App would remove this tradeoff
          // entirely, but requires TCP ingress, which needs a Dedicated
          // (always-billed, non-scale-to-zero) workload profile on this
          // shared staging+production environment -- deferred as a bigger,
          // costlier change than this incident fix warrants.
          resources: { cpu: json('1.25'), memory: '2.5Gi' } // PaddleOCR/vision-fallback + PII-redaction headroom
          env: concat([
            { name: 'QUEUE_PROVIDER', value: 'postgres' }
            // Where this container reaches apps/api's internal queue
            // endpoints — apiApp's own resource, so this creates an
            // implicit dependsOn (the worker deploys after the API). Bare
            // host, no /api/v1 — matches apps/mobile/src/api/client.ts's
            // identical apiBaseUrl convention; HttpPollingQueueClient
            // appends the versioned prefix itself.
            { name: 'API_BASE_URL', value: 'https://${apiApp.properties.configuration.ingress.fqdn}' }
            { name: 'AI_PROVIDER', value: 'azure-foundry' }
            { name: 'AZURE_FOUNDRY_ENDPOINT', value: azureFoundryEndpoint }
            { name: 'AZURE_FOUNDRY_API_KEY', secretRef: 'foundry-api-key' }
            { name: 'AZURE_FOUNDRY_API_VERSION', value: '2024-10-21' }
            { name: 'AZURE_FOUNDRY_DEPLOYMENT_TEXT', value: 'gpt-4.1-mini' }
            { name: 'AZURE_FOUNDRY_DEPLOYMENT_VISION', value: 'gpt-5-mini' }
            { name: 'PII_REDACTION_PROVIDER', value: piiRedactionProvider }
            { name: 'AZURE_LANGUAGE_ENDPOINT', value: azureLanguageEndpoint }
          ], storageEnv, queueEnv)
        }
        {
          // Real clamd (spec §20, Decision D3) — was never wired here
          // before; malware_scan.py's CLAMAV_HOST/PORT defaults
          // (localhost:3310) already assumed a sidecar exactly like this,
          // it just didn't exist yet, so every scan failed with
          // "Connection refused" (confirmed live in staging). Containers
          // within one Container App share a network namespace, so
          // "localhost" here really does reach this container — no
          // service/DNS config needed. Same image as docker-compose.yml's
          // local clamav service, for the same proven-working defaults
          // (listens on TCP 3310 out of the box).
          //
          // No persistent volume for the virus DB yet — freshclam
          // re-downloads it on every cold start (minReplicas: 0 means this
          // happens somewhat often), which is a real cost/latency tradeoff
          // accepted for now rather than solved; worth adding an Azure
          // Files-backed volume later if cold-start time proves painful in
          // practice.
          name: 'clamav'
          image: 'clamav/clamav:1.4-debian'
          // Shrunk from 1.0/2Gi to make room for document-worker's bump
          // above within the replica's fixed 2.0 vCPU/4Gi total ceiling.
          // A first attempt at 0.5/1Gi OOMKilled clamav itself -- its
          // signature databases alone need roughly 800Mi-1Gi loaded, so
          // 1Gi with zero scan-time headroom wasn't enough.
          resources: { cpu: json('0.75'), memory: '1.5Gi' }
        }
      ]
      scale: {
        minReplicas: workerMinReplicas
        maxReplicas: 3
        rules: [
          {
            // Cost-reduction cutover off Azure Service Bus's azure-servicebus
            // scaler — this is what wakes the worker back up from
            // workerMinReplicas=0 when a document is uploaded, exactly like
            // the servicebus-scale rule it replaces. KEDA's postgresql
            // scaler (stable/documented upstream, not Azure-specific) counts
            // pending work instead of Service Bus's own queue depth;
            // `connection` mirrors azure-servicebus's identical
            // `auth`/`triggerParameter` shape above, just pointed at
            // database-url instead.
            //
            // Confirmed live (2026-10-29) the query must count BOTH
            // worker-bound queues, not just document.scan.requested: a
            // paste-text upload skips scanning entirely and goes straight to
            // document.process.requested, so the original scan-only query
            // saw zero pending work and never woke the worker up — staging
            // got stuck permanently on workerMinReplicas=0 until this was
            // widened (confirmed via ContainerAppSystemLogs_CL: a scale-down
            // event, then no scale-up activity at all despite a real pending
            // message).
            name: 'postgres-queue-scale'
            custom: {
              type: 'postgresql'
              metadata: {
                query: 'SELECT COUNT(*) FROM queue_messages WHERE queue_name IN (\'document.scan.requested\', \'document.process.requested\') AND status = \'PENDING\''
                targetQueryValue: '5'
              }
              auth: [
                { secretRef: 'database-url', triggerParameter: 'connection' }
              ]
            }
          }
        ]
      }
    }
  }
}

output apiUrl string = 'https://${apiApp.properties.configuration.ingress.fqdn}'
output keyVaultName string = keyVault.name
