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

// Phase 1c: every app-runtime secret lives here, read back by both
// Container Apps via their own system-assigned managed identity + a
// Key Vault Secrets User role assignment (below) — never a plain literal
// `value:` in a Container App secret. RBAC-mode authorization (not the
// legacy access-policy model), since it composes with standard role
// assignments like every other Azure resource rather than a
// vault-specific permissions list.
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

// Built-in "Key Vault Secrets User" role — read-only secret access, no
// write/manage/list-other-vaults capability. Least-privilege on purpose:
// the apps only ever need to read the four secrets above.
var keyVaultSecretsUserRoleId = '4633458b-17de-408a-b874-0445c86b69e6'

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
    type: 'SystemAssigned'
  }
  properties: {
    managedEnvironmentId: containerAppsEnv.id
    configuration: {
      ingress: {
        external: true
        targetPort: 3000
        transport: 'auto'
      }
      // Key Vault references, not literal values (Phase 1c) — each reads
      // through this app's own system-assigned identity, granted access
      // by the role assignment below. NOTE (known first-deploy race,
      // inherent to Container Apps + a brand-new system-assigned identity
      // — not fixable within a single linear deployment): the role
      // assignment needs this app's identity to exist first, so it can
      // only be created *after* this resource, which means the very
      // first revision may attempt to start before RBAC has propagated
      // and fail to pull these secrets. If that happens on first deploy,
      // `az containerapp revision restart` once the role assignment has
      // landed (usually well under a minute) resolves it — every
      // redeploy after that is unaffected.
      secrets: [
        { name: 'database-url', keyVaultUrl: '${keyVault.properties.vaultUri}secrets/database-url', identity: 'system' }
        { name: 'jwt-dev-secret', keyVaultUrl: '${keyVault.properties.vaultUri}secrets/jwt-dev-secret', identity: 'system' }
        { name: 'service-bus-connection', keyVaultUrl: '${keyVault.properties.vaultUri}secrets/service-bus-connection', identity: 'system' }
        { name: 'acr-password', keyVaultUrl: '${keyVault.properties.vaultUri}secrets/acr-password', identity: 'system' }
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
    type: 'SystemAssigned'
  }
  properties: {
    managedEnvironmentId: containerAppsEnv.id
    configuration: {
      ingress: null // internal queue consumer — spec §24: independently deployable/scalable, never publicly reachable
      // Key Vault references — see apiApp's identical secrets block above
      // for the known first-deploy RBAC-propagation race and its fix.
      secrets: [
        { name: 'service-bus-connection', keyVaultUrl: '${keyVault.properties.vaultUri}secrets/service-bus-connection', identity: 'system' }
        { name: 'acr-password', keyVaultUrl: '${keyVault.properties.vaultUri}secrets/acr-password', identity: 'system' }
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

// Grants each Container App's own system-assigned identity read access to
// this vault's secrets — nothing more (least privilege). Must come after
// both apps exist (needs their identity.principalId, only assigned once
// the resource is created), which is also exactly why the first-deploy
// race documented on both apps' `secrets:` blocks above is unavoidable
// within one linear deployment.
resource apiKvAccess 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(keyVault.id, apiApp.id, keyVaultSecretsUserRoleId)
  scope: keyVault
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', keyVaultSecretsUserRoleId)
    principalId: apiApp.identity.principalId
    principalType: 'ServicePrincipal'
  }
}

resource workerKvAccess 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(keyVault.id, workerApp.id, keyVaultSecretsUserRoleId)
  scope: keyVault
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', keyVaultSecretsUserRoleId)
    principalId: workerApp.identity.principalId
    principalType: 'ServicePrincipal'
  }
}

output apiUrl string = 'https://${apiApp.properties.configuration.ingress.fqdn}'
output serviceBusNamespace string = serviceBus.name
output keyVaultName string = keyVault.name
