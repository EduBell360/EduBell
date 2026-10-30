import { Injectable } from "@nestjs/common";
import { BlobSASPermissions, BlobServiceClient, type ContainerClient } from "@azure/storage-blob";
import { AppConfigService } from "../../config/app-config.service";
import type { SignedUrlParams, StorageProvider, UploadObjectParams } from "./storage-provider.interface";

/// Real Azure Blob Storage implementation (Phase 4 of the Azure production
/// plan) — a `key` here (e.g. "quarantine/acc-1/doc-1.pdf") is the blob name
/// within one shared container (AZURE_STORAGE_CONTAINER_NAME), mirroring how
/// LocalDiskStorageProvider treats it as a relative filesystem path and
/// CloudflareR2Provider treats it as an S3 object key — same STORAGE_PREFIXES
/// convention (quarantine/processing/canonical), same interface, no business
/// logic elsewhere needs to change.
///
/// SAS URLs (getSignedUrl) require account-key auth, which is exactly what a
/// connection string provides (as opposed to a SAS-token-only or Azure AD
/// connection string) — asserted explicitly below rather than failing with an
/// opaque SDK error deep inside generateSasUrl.
@Injectable()
export class AzureBlobStorageProvider implements StorageProvider {
  private client: BlobServiceClient | null = null;
  private container: ContainerClient | null = null;

  constructor(private readonly config: AppConfigService) {}

  private assertConfigured(): void {
    const required = ["AZURE_STORAGE_CONNECTION_STRING", "AZURE_STORAGE_CONTAINER_NAME"] as const;
    const missing = required.filter((key) => !this.config.get(key));
    if (missing.length > 0) {
      throw new Error(
        `AzureBlobStorageProvider selected (STORAGE_PROVIDER=azure-blob) but missing env vars: ${missing.join(", ")}. ` +
          "See .env.example.",
      );
    }
  }

  private getContainer(): ContainerClient {
    this.assertConfigured();
    if (!this.container) {
      this.client = BlobServiceClient.fromConnectionString(this.config.get("AZURE_STORAGE_CONNECTION_STRING") as string);
      this.container = this.client.getContainerClient(this.config.get("AZURE_STORAGE_CONTAINER_NAME") as string);
    }
    return this.container;
  }

  async upload(params: UploadObjectParams): Promise<{ key: string; etag?: string }> {
    const blockBlobClient = this.getContainer().getBlockBlobClient(params.key);
    const result = await blockBlobClient.uploadData(params.body, {
      blobHTTPHeaders: { blobContentType: params.contentType },
      metadata: params.metadata,
    });
    return { key: params.key, etag: result.etag };
  }

  async getSignedUrl(params: SignedUrlParams): Promise<string> {
    const blockBlobClient = this.getContainer().getBlockBlobClient(params.key);
    if (!blockBlobClient.credential || !("generateSasUrl" in blockBlobClient)) {
      // Defensive — fromConnectionString with an account-key connection
      // string always yields shared-key credentials, so this should be
      // unreachable, but a clear error beats an opaque SDK failure if the
      // connection string's auth shape ever changes.
      throw new Error("AzureBlobStorageProvider.getSignedUrl requires an account-key connection string.");
    }
    return blockBlobClient.generateSasUrl({
      permissions: BlobSASPermissions.parse(params.operation === "GET" ? "r" : "w"),
      expiresOn: new Date(Date.now() + params.expiresInSeconds * 1000),
    });
  }

  async copy(sourceKey: string, destKey: string): Promise<void> {
    const container = this.getContainer();
    const sourceClient = container.getBlockBlobClient(sourceKey);
    const destClient = container.getBlockBlobClient(destKey);
    // Server-side copy (the bytes never round-trip through this process) —
    // await the whole operation rather than firing-and-forgetting, since
    // callers depend on the copy having genuinely completed by the time
    // this resolves (spec §21's quarantine -> processing -> canonical move).
    const poller = await destClient.beginCopyFromURL(sourceClient.url);
    await poller.pollUntilDone();
  }

  async delete(key: string): Promise<void> {
    await this.getContainer().getBlockBlobClient(key).deleteIfExists();
  }

  async exists(key: string): Promise<boolean> {
    return this.getContainer().getBlockBlobClient(key).exists();
  }

  async getObject(key: string): Promise<Buffer> {
    return this.getContainer().getBlockBlobClient(key).downloadToBuffer();
  }
}
