using 'main.bicep'

// Manual/developer deployment convenience only — CI (.github/workflows/deploy.yml)
// passes every parameter inline from GitHub Environment secrets instead, so
// staging's and production's secret values are never in the same place at
// once (spec §60). Fill in the placeholders below only for a local
// `az deployment group create --parameters infrastructure/azure/staging.bicepparam`.
param environmentName = 'staging'
param ghcrUsername = '<github-username-owning-the-pat>'
param ghcrPat = '<github-pat-with-read-packages>'
param apiImageTag = 'latest'
param workerImageTag = 'latest'
param databaseUrl = '<supabase-postgres-connection-string>'
param jwtSigningSecret = '<a-real-random-secret-staging-only-uses-AUTH_MODE=local>'
param adminAllowedEmails = 'you@example.com'
param corsAllowedOrigins = 'https://staging-admin.edubell.example'
param claudeApiKey = '<anthropic-api-key>'
// Optional — leave unset (defaults to '') to keep EMAIL_PROVIDER=console.
// param smtpPassword = '<godaddy-mailbox-password>'
param apiMinReplicas = 0
param workerMinReplicas = 0
