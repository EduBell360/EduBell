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

resource logAnalytics 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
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
  properties: { value: foundryAccount.listKeys().key1 }
}

// Azure AI Foundry (Phase 5) — Decision-mandated: this account's region is
// pinned to eastus regardless of `location`, independent of the rest of the
// stack. Not a style choice — gpt-4o/gpt-4o-mini GlobalStandard deployments
// have their own regional model-catalog availability separate from where
// the rest of this app's resources live, and once a Cognitive Services
// account is created in a region it can never be moved without deleting and
// recreating it under a new name (the endpoint URL is derived from the
// name+region pair). eastus is where this account was first provisioned and
// verified to have both models available.
resource foundryAccount 'Microsoft.CognitiveServices/accounts@2023-05-01' = {
  name: 'edubell-foundry${resourceSuffix}'
  location: 'eastus'
  kind: 'OpenAI'
  sku: { name: 'S0' }
  properties: {
    customSubDomainName: 'edubell-foundry${resourceSuffix}'
    publicNetworkAccess: 'Enabled'
  }
}

// Two-tier model routing (Phase 5's cost-optimization design, the single
// biggest lever on AI spend): a cheap deployment for the common case (OCR
// confidence already cleared the threshold, text-only extraction) and a
// stronger vision-capable deployment reserved for the vision-fallback path
// only (low-OCR-confidence documents) — see azure_foundry_provider.py's own
// deployment-selection logic, which picks between these by env var based on
// whether document_bytes is populated.
// Model choice is quota-constrained, not just cost-constrained: this
// subscription's default free GlobalStandard TPM quota is 0 for every
// current-generation flagship model (gpt-5, gpt-5.1 through gpt-5.6, all
// verified via `az cognitiveservices usage list` before picking these) —
// only gpt-5-mini (500K TPM) and the older gpt-4.1-mini (200K TPM, Legacy
// but still deployable) have any quota granted at all. Picked accordingly:
// gpt-4.1-mini for the cheap text tier, gpt-5-mini (newer generation, more
// capable) as the "stronger" vision-fallback tier — a real two-tier split
// within what's actually available today, not the ideal pairing. Request a
// GlobalStandard quota increase for a flagship model (Azure Portal > AI
// Foundry > Quotas) if gpt-5-mini's vision-fallback extraction quality
// proves insufficient once there's real data to judge it by.
resource foundryDeploymentText 'Microsoft.CognitiveServices/accounts/deployments@2023-05-01' = {
  parent: foundryAccount
  name: 'gpt-4.1-mini'
  sku: { name: 'GlobalStandard', capacity: 10 }
  properties: {
    model: { format: 'OpenAI', name: 'gpt-4.1-mini', version: '2025-04-14' }
  }
}

resource foundryDeploymentVision 'Microsoft.CognitiveServices/accounts/deployments@2023-05-01' = {
  parent: foundryAccount
  name: 'gpt-5-mini'
  sku: { name: 'GlobalStandard', capacity: 10 }
  properties: {
    model: { format: 'OpenAI', name: 'gpt-5-mini', version: '2025-08-07' }
  }
  dependsOn: [
    foundryDeploymentText // deployments on one account provision sequentially, not in parallel
  ]
}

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

resource containerAppsEnv 'Microsoft.App/managedEnvironments@2024-03-01' = {
  name: 'edubell-env${resourceSuffix}'
  location: location
  properties: {
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: logAnalytics.properties.customerId
        sharedKey: logAnalytics.listKeys().primarySharedKey
      }
    }
  }
}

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
    managedEnvironmentId: containerAppsEnv.id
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
            { name: 'AZURE_FOUNDRY_ENDPOINT', value: foundryAccount.properties.endpoint }
            { name: 'AZURE_FOUNDRY_API_KEY', secretRef: 'foundry-api-key' }
            { name: 'AZURE_FOUNDRY_API_VERSION', value: '2024-10-21' }
            { name: 'AZURE_FOUNDRY_DEPLOYMENT', value: foundryDeploymentText.name }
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
    managedEnvironmentId: containerAppsEnv.id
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
            { name: 'AZURE_FOUNDRY_ENDPOINT', value: foundryAccount.properties.endpoint }
            { name: 'AZURE_FOUNDRY_API_KEY', secretRef: 'foundry-api-key' }
            { name: 'AZURE_FOUNDRY_API_VERSION', value: '2024-10-21' }
            { name: 'AZURE_FOUNDRY_DEPLOYMENT_TEXT', value: foundryDeploymentText.name }
            { name: 'AZURE_FOUNDRY_DEPLOYMENT_VISION', value: foundryDeploymentVision.name }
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
