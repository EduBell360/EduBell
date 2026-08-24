// One-time bootstrap, run manually (not part of deploy.yml) — a single
// Azure Container Registry shared by staging and production, since image
// tags/names already disambiguate by environment at the Container App
// level (see main.bicep). See infrastructure/azure/README.md for the
// `az deployment group create` invocation.
@description('Globally-unique ACR name (5-50 alphanumeric characters).')
param registryName string

param location string = resourceGroup().location

@description('Basic is enough at MVP scale; Standard/Premium add geo-replication and higher throughput if needed later.')
@allowed(['Basic', 'Standard', 'Premium'])
param sku string = 'Basic'

resource registry 'Microsoft.ContainerRegistry/registries@2023-07-01' = {
  name: registryName
  location: location
  sku: { name: sku }
  properties: {
    adminUserEnabled: true // simplest auth for azure/docker-login in deploy.yml; switch to managed identity later if desired
  }
}

output loginServer string = registry.properties.loginServer
