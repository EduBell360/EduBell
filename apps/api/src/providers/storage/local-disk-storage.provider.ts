import { Injectable } from "@nestjs/common";
import { promises as fs } from "node:fs";
import * as path from "node:path";
import { randomUUID } from "node:crypto";
import { AppConfigService } from "../../config/app-config.service";
import type { SignedUrlParams, StorageProvider, UploadObjectParams } from "./storage-provider.interface";

/// Dev-only StorageProvider backing onto the local filesystem, so the full
/// upload → quarantine → processing → canonical pipeline can be exercised
/// without any Cloudflare R2 account (user decision: mock everything for now).
/// Swap STORAGE_PROVIDER=r2 once credentials exist — no business logic changes.
@Injectable()
export class LocalDiskStorageProvider implements StorageProvider {
  constructor(private readonly config: AppConfigService) {}

  private get root(): string {
    return path.resolve(process.cwd(), this.config.get("LOCAL_STORAGE_ROOT"));
  }

  private resolvePath(key: string): string {
    return path.join(this.root, key);
  }

  async upload(params: UploadObjectParams): Promise<{ key: string; etag?: string }> {
    const filePath = this.resolvePath(params.key);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, params.body);
    return { key: params.key };
  }

  async getSignedUrl(params: SignedUrlParams): Promise<string> {
    // No real HTTP file server in dev — return a self-describing pseudo-URL
    // carrying enough info for a future `documents` "view source" endpoint to
    // validate and stream the file. Never a publicly reachable URL (spec §21).
    const token = randomUUID();
    const expiresAt = Date.now() + params.expiresInSeconds * 1000;
    return `local-signed://${encodeURIComponent(params.key)}?token=${token}&expiresAt=${expiresAt}&op=${params.operation}`;
  }

  async copy(sourceKey: string, destKey: string): Promise<void> {
    const src = this.resolvePath(sourceKey);
    const dest = this.resolvePath(destKey);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.copyFile(src, dest);
  }

  async delete(key: string): Promise<void> {
    await fs.rm(this.resolvePath(key), { force: true });
  }

  async exists(key: string): Promise<boolean> {
    try {
      await fs.access(this.resolvePath(key));
      return true;
    } catch {
      return false;
    }
  }

  async getObject(key: string): Promise<Buffer> {
    return fs.readFile(this.resolvePath(key));
  }
}
