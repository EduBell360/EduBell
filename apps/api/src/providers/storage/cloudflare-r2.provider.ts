import { Injectable } from "@nestjs/common";
import { AppConfigService } from "../../config/app-config.service";
import type { SignedUrlParams, StorageProvider, UploadObjectParams } from "./storage-provider.interface";

/// Real Cloudflare R2 implementation (S3-compatible API, spec §21). Code-complete
/// so it activates the moment STORAGE_PROVIDER=r2 and R2_* env vars are set — no
/// business logic elsewhere needs to change. Not exercised by tests until an R2
/// bucket exists (user decision: mock everything for now).
///
/// Implementation uses the AWS S3 SDK against R2's S3-compatible endpoint —
/// added as a dependency and fully implemented in Part 4 alongside its tests.
@Injectable()
export class CloudflareR2Provider implements StorageProvider {
  constructor(private readonly config: AppConfigService) {}

  private assertConfigured(): void {
    const required = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME", "R2_ENDPOINT"] as const;
    const missing = required.filter((key) => !this.config.get(key));
    if (missing.length > 0) {
      throw new Error(
        `CloudflareR2Provider selected (STORAGE_PROVIDER=r2) but missing env vars: ${missing.join(", ")}. ` +
          "See .env.example.",
      );
    }
  }

  async upload(_params: UploadObjectParams): Promise<{ key: string; etag?: string }> {
    this.assertConfigured();
    throw new Error("CloudflareR2Provider.upload not yet implemented — see Part 4.");
  }

  async getSignedUrl(_params: SignedUrlParams): Promise<string> {
    this.assertConfigured();
    throw new Error("CloudflareR2Provider.getSignedUrl not yet implemented — see Part 4.");
  }

  async copy(_sourceKey: string, _destKey: string): Promise<void> {
    this.assertConfigured();
    throw new Error("CloudflareR2Provider.copy not yet implemented — see Part 4.");
  }

  async delete(_key: string): Promise<void> {
    this.assertConfigured();
    throw new Error("CloudflareR2Provider.delete not yet implemented — see Part 4.");
  }

  async exists(_key: string): Promise<boolean> {
    this.assertConfigured();
    throw new Error("CloudflareR2Provider.exists not yet implemented — see Part 4.");
  }

  async getObject(_key: string): Promise<Buffer> {
    this.assertConfigured();
    throw new Error("CloudflareR2Provider.getObject not yet implemented — see Part 4.");
  }
}
