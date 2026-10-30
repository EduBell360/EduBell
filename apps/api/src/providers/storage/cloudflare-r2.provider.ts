import { Injectable } from "@nestjs/common";
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  NotFound,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl as presignS3Url } from "@aws-sdk/s3-request-presigner";
import { AppConfigService } from "../../config/app-config.service";
import type { SignedUrlParams, StorageProvider, UploadObjectParams } from "./storage-provider.interface";

/// Real Cloudflare R2 implementation (S3-compatible API, spec §21) — R2 is
/// accessed through the AWS S3 SDK pointed at R2's own endpoint
/// (`https://<account>.r2.cloudflarestorage.com`), not a Cloudflare-specific
/// SDK; `forcePathStyle: true` because R2's per-account endpoint (as opposed
/// to a per-bucket virtual-hosted one) only resolves `bucket/key` paths, not
/// `bucket.<account>.r2.cloudflarestorage.com` subdomains. `region: "auto"`
/// is R2's documented placeholder — it has no AWS-style regions.
@Injectable()
export class CloudflareR2Provider implements StorageProvider {
  private client: S3Client | null = null;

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

  private getClient(): S3Client {
    this.assertConfigured();
    if (!this.client) {
      this.client = new S3Client({
        region: "auto",
        endpoint: this.config.get("R2_ENDPOINT") as string,
        forcePathStyle: true,
        credentials: {
          accessKeyId: this.config.get("R2_ACCESS_KEY_ID") as string,
          secretAccessKey: this.config.get("R2_SECRET_ACCESS_KEY") as string,
        },
      });
    }
    return this.client;
  }

  private getBucket(): string {
    return this.config.get("R2_BUCKET_NAME") as string;
  }

  async upload(params: UploadObjectParams): Promise<{ key: string; etag?: string }> {
    const result = await this.getClient().send(
      new PutObjectCommand({
        Bucket: this.getBucket(),
        Key: params.key,
        Body: params.body,
        ContentType: params.contentType,
        Metadata: params.metadata,
      }),
    );
    return { key: params.key, etag: result.ETag };
  }

  async getSignedUrl(params: SignedUrlParams): Promise<string> {
    const command =
      params.operation === "GET"
        ? new GetObjectCommand({ Bucket: this.getBucket(), Key: params.key })
        : new PutObjectCommand({ Bucket: this.getBucket(), Key: params.key });
    return presignS3Url(this.getClient(), command, { expiresIn: params.expiresInSeconds });
  }

  async copy(sourceKey: string, destKey: string): Promise<void> {
    await this.getClient().send(
      new CopyObjectCommand({
        Bucket: this.getBucket(),
        // Cross-bucket-capable form ("bucket/key") even though source and
        // dest share this same bucket today — CopySource always needs the
        // bucket segment, unlike Key elsewhere. Percent-encode the key: a
        // storageKey containing e.g. a literal "+" or "?" would otherwise be
        // misparsed as part of CopySource's query string.
        CopySource: `${this.getBucket()}/${encodeURIComponent(sourceKey)}`,
        Key: destKey,
      }),
    );
  }

  async delete(key: string): Promise<void> {
    await this.getClient().send(new DeleteObjectCommand({ Bucket: this.getBucket(), Key: key }));
  }

  async exists(key: string): Promise<boolean> {
    try {
      await this.getClient().send(new HeadObjectCommand({ Bucket: this.getBucket(), Key: key }));
      return true;
    } catch (error) {
      if (error instanceof NotFound) return false;
      // A HeadObject 404 sometimes surfaces as a generic error with
      // $metadata.httpStatusCode rather than the typed NotFound class,
      // depending on the SDK version's error deserialization — checked
      // defensively rather than trusting only the typed exception.
      if (error && typeof error === "object" && "$metadata" in error && (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404) {
        return false;
      }
      throw error;
    }
  }

  async getObject(key: string): Promise<Buffer> {
    const result = await this.getClient().send(new GetObjectCommand({ Bucket: this.getBucket(), Key: key }));
    const bytes = await result.Body?.transformToByteArray();
    if (!bytes) {
      throw new Error(`CloudflareR2Provider.getObject: empty body for key "${key}".`);
    }
    return Buffer.from(bytes);
  }
}
