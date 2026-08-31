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

@description('Container image tag to deploy (the git SHA the deploy.yml workflow just built and pushed).')
param imageTag string

@description('Full ACR login server, e.g. edubellacr.azurecr.io.')
param acrLoginServer string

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
resource serviceBus 'Microsoft.ServiceBus/namespaces@2022-10-01-preview' = {
  name: 'edubell-sb${resourceSuffix}'
  location: location
  sku: {
    name: 'Standard' // Standard tier required for topic/queue-count and KEDA scaling support
  }
}

var queueNames = [
  'document.scan.requested'
  'document.scan.completed'
  'document.process.requested'
  'document.process.completed'
]

resource serviceBusQueues 'Microsoft.ServiceBus/namespaces/queues@2022-10-01-preview' = [
  for queueName in queueNames: {
    parent: serviceBus
    name: queueName
    properties: {
      lockDuration: 'PT1M'
      maxDeliveryCount: 5
    }
  }
]

resource serviceBusAuthRule 'Microsoft.ServiceBus/namespaces/AuthorizationRules@2022-10-01-preview' = {
  parent: serviceBus
  name: 'edubell-app'
  properties: {
    rights: ['Listen', 'Send']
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

resource kvSecretServiceBus 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: keyVault
  name: 'service-bus-connection'
  properties: { value: serviceBusAuthRule.listKeys().primaryConnectionString }
}

resource kvSecretAcrPassword 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: keyVault
  name: 'acr-password'
  properties: {
    value: listCredentials(resourceId('Microsoft.ContainerRegistry/registries', split(acrLoginServer, '.')[0]), '2023-07-01').passwords[0].value
  }
}

resource kvSecretFoundryKey 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: keyVault
  name: 'foundry-api-key'
  properties: { value: azureFoundryApiKey }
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
      secrets: [
        { name: 'database-url', keyVaultUrl: '${keyVault.properties.vaultUri}secrets/database-url', identity: appIdentity.id }
        { name: 'jwt-dev-secret', keyVaultUrl: '${keyVault.properties.vaultUri}secrets/jwt-dev-secret', identity: appIdentity.id }
        { name: 'service-bus-connection', keyVaultUrl: '${keyVault.properties.vaultUri}secrets/service-bus-connection', identity: appIdentity.id }
        { name: 'acr-password', keyVaultUrl: '${keyVault.properties.vaultUri}secrets/acr-password', identity: appIdentity.id }
        { name: 'foundry-api-key', keyVaultUrl: '${keyVault.properties.vaultUri}secrets/foundry-api-key', identity: appIdentity.id }
      ]
      registries: [
        {
          server: acrLoginServer
          username: split(acrLoginServer, '.')[0]
          passwordSecretRef: 'acr-password'
        }
      ]
    }
    template: {
      containers: [
        {
          name: 'api'
          image: '${acrLoginServer}/edubell-api:${imageTag}'
          resources: { cpu: json('0.5'), memory: '1Gi' }
          env: [
            { name: 'NODE_ENV', value: nodeEnv }
            { name: 'DATABASE_URL', secretRef: 'database-url' }
            { name: 'AUTH_MODE', value: environmentName == 'production' ? 'auth0' : 'local' }
            { name: 'JWT_DEV_SECRET', secretRef: 'jwt-dev-secret' }
            { name: 'OTP_PROVIDER', value: environmentName == 'production' ? 'http' : 'mock' }
            { name: 'QUEUE_PROVIDER', value: 'azure-service-bus' }
            { name: 'AZURE_SERVICE_BUS_CONNECTION_STRING', secretRef: 'service-bus-connection' }
            { name: 'STORAGE_PROVIDER', value: 'r2' }
            { name: 'ADMIN_ALLOWED_EMAILS', value: adminAllowedEmails }
            { name: 'CORS_ALLOWED_ORIGINS', value: corsAllowedOrigins }
            { name: 'AI_PROVIDER', value: 'azure-foundry' }
            { name: 'AZURE_FOUNDRY_ENDPOINT', value: azureFoundryEndpoint }
            { name: 'AZURE_FOUNDRY_API_KEY', secretRef: 'foundry-api-key' }
            { name: 'AZURE_FOUNDRY_API_VERSION', value: '2024-10-21' }
            { name: 'AZURE_FOUNDRY_DEPLOYMENT', value: 'gpt-4.1-mini' }
          ]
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
      secrets: [
        { name: 'service-bus-connection', keyVaultUrl: '${keyVault.properties.vaultUri}secrets/service-bus-connection', identity: appIdentity.id }
        { name: 'acr-password', keyVaultUrl: '${keyVault.properties.vaultUri}secrets/acr-password', identity: appIdentity.id }
        { name: 'foundry-api-key', keyVaultUrl: '${keyVault.properties.vaultUri}secrets/foundry-api-key', identity: appIdentity.id }
      ]
      registries: [
        {
          server: acrLoginServer
          username: split(acrLoginServer, '.')[0]
          passwordSecretRef: 'acr-password'
        }
      ]
    }
    template: {
      containers: [
        {
          name: 'document-worker'
          image: '${acrLoginServer}/edubell-document-worker:${imageTag}'
          resources: { cpu: json('1.0'), memory: '2Gi' } // PaddleOCR/vision-fallback headroom
          env: [
            { name: 'QUEUE_PROVIDER', value: 'azure-service-bus' }
            { name: 'AZURE_SERVICE_BUS_CONNECTION_STRING', secretRef: 'service-bus-connection' }
            { name: 'STORAGE_PROVIDER', value: 'r2' }
            { name: 'AI_PROVIDER', value: 'azure-foundry' }
            { name: 'AZURE_FOUNDRY_ENDPOINT', value: azureFoundryEndpoint }
            { name: 'AZURE_FOUNDRY_API_KEY', secretRef: 'foundry-api-key' }
            { name: 'AZURE_FOUNDRY_API_VERSION', value: '2024-10-21' }
            { name: 'AZURE_FOUNDRY_DEPLOYMENT_TEXT', value: 'gpt-4.1-mini' }
            { name: 'AZURE_FOUNDRY_DEPLOYMENT_VISION', value: 'gpt-5-mini' }
          ]
        }
      ]
      scale: {
        minReplicas: workerMinReplicas
        maxReplicas: 3
        rules: [
          {
            name: 'servicebus-scale'
            custom: {
              type: 'azure-servicebus'
              metadata: {
                queueName: 'document.scan.requested'
                messageCount: '5'
              }
              auth: [
                { secretRef: 'service-bus-connection', triggerParameter: 'connection' }
              ]
            }
          }
        ]
      }
    }
  }
}

output apiUrl string = 'https://${apiApp.properties.configuration.ingress.fqdn}'
output serviceBusNamespace string = serviceBus.name
output keyVaultName string = keyVault.name
