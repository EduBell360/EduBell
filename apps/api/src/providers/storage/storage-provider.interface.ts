export interface UploadObjectParams {
  key: string;
  body: Buffer;
  contentType: string;
  metadata?: Record<string, string>;
}

export interface SignedUrlParams {
  key: string;
  expiresInSeconds: number;
  operation: "GET" | "PUT";
}

/// Business logic depends on this interface only — never on the R2 SDK or the
/// local filesystem directly (spec §7, §21). All documents are private; the
/// only way to read one is a short-lived signed URL.
export interface StorageProvider {
  upload(params: UploadObjectParams): Promise<{ key: string; etag?: string }>;
  getSignedUrl(params: SignedUrlParams): Promise<string>;
  copy(sourceKey: string, destKey: string): Promise<void>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
  getObject(key: string): Promise<Buffer>;
}

export const STORAGE_PROVIDER = Symbol("STORAGE_PROVIDER");

/// Logical prefixes within the bucket/local root (spec §21).
export const STORAGE_PREFIXES = {
  QUARANTINE: "quarantine",
  PROCESSING: "processing",
  CANONICAL: "canonical",
} as const;
