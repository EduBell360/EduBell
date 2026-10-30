using 'main.bicep'

// Manual/developer deployment convenience only — CI (.github/workflows/deploy.yml)
// passes every parameter inline from GitHub Environment secrets instead, so
// staging's and production's secret values are never in the same place at
// once (spec §60). Fill in the placeholders below only for a local
// `az deployment group create --parameters infrastructure/azure/staging.bicepparam`.
param environmentName = 'staging'
param acrLoginServer = '<your-acr-name>.azurecr.io'
param apiImageTag = 'latest'
param workerImageTag = 'latest'
param databaseUrl = '<supabase-postgres-connection-string>'
param jwtSigningSecret = '<a-real-random-secret-staging-only-uses-AUTH_MODE=local>'
param adminAllowedEmails = 'you@example.com'
param corsAllowedOrigins = 'https://staging-admin.edubell.example'
// Shared Azure AI Foundry account (kind: AIServices) — see
// kvSecretFoundryKey's comment in main.bicep for why this isn't provisioned
// by this template.
param azureFoundryEndpoint = '<https://your-foundry-resource.openai.azure.com/>'
param azureFoundryApiKey = '<azure-ai-foundry-api-key>'
// Optional — leave unset (defaults to '') to keep PII_REDACTION_PROVIDER=none.
// Same account as above, just its generic Cognitive Services host — verified
// live that azureFoundryApiKey already authenticates it too.
// param azureLanguageEndpoint = '<https://your-foundry-resource.cognitiveservices.azure.com>'
// Optional — leave unset (defaults to '') to keep EMAIL_PROVIDER=console.
// param smtpPassword = '<godaddy-mailbox-password>'
param apiMinReplicas = 0
param workerMinReplicas = 0
