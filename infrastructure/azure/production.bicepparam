using 'main.bicep'

// See staging.bicepparam's doc comment — manual/developer use only.
param environmentName = 'production'
param ghcrUsername = '<github-username-owning-the-pat>'
param ghcrPat = '<github-pat-with-read-packages>'
param apiImageTag = 'latest'
param workerImageTag = 'latest'
param databaseUrl = '<supabase-postgres-connection-string>'
// AUTH_MODE=production forces 'auth0' (main.bicep), so this value is never
// actually used — still required because the parameter itself is not optional.
param jwtSigningSecret = 'unused-in-production-auth-mode-is-auth0'
param adminAllowedEmails = 'you@example.com'
param corsAllowedOrigins = 'https://app.edubell.example,https://admin.edubell.example'
param claudeApiKey = '<anthropic-api-key>'
// Optional — leave unset (defaults to '') to keep EMAIL_PROVIDER=console.
// param smtpPassword = '<godaddy-mailbox-password>'
param apiMinReplicas = 1
param workerMinReplicas = 1
