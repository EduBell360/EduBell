using 'main.bicep'

// See staging.bicepparam's doc comment — manual/developer use only.
param environmentName = 'production'
param acrLoginServer = '<your-acr-name>.azurecr.io'
param apiImageTag = 'latest'
param workerImageTag = 'latest'
param databaseUrl = '<supabase-postgres-connection-string>'
// AUTH_MODE=production forces 'auth0' (main.bicep), so this value is never
// actually used — still required because the parameter itself is not optional.
param jwtSigningSecret = 'unused-in-production-auth-mode-is-auth0'
param adminAllowedEmails = 'you@example.com'
param corsAllowedOrigins = 'https://app.edubell.example,https://admin.edubell.example'
// Shared Azure AI Foundry account (kind: AIServices) — same value as
// staging.bicepparam, provisioned once outside this template. See
// kvSecretFoundryKey's comment in main.bicep.
param azureFoundryEndpoint = '<https://your-foundry-resource.openai.azure.com/>'
param azureFoundryApiKey = '<azure-ai-foundry-api-key>'
// Optional — leave unset (defaults to '') to keep PII_REDACTION_PROVIDER=none.
// Same account as above, just its generic Cognitive Services host — verified
// live that azureFoundryApiKey already authenticates it too.
// param azureLanguageEndpoint = '<https://your-foundry-resource.cognitiveservices.azure.com>'
// Optional — leave unset (defaults to '') to keep EMAIL_PROVIDER=console.
// param smtpPassword = '<godaddy-mailbox-password>'
param apiMinReplicas = 1
param workerMinReplicas = 1
