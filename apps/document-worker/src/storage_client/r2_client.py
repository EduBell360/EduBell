"""Real Cloudflare R2 StorageClient (S3-compatible API, spec §21).

Uses boto3's S3 client pointed at R2's own endpoint (not a
Cloudflare-specific SDK) — same approach as
apps/api/src/providers/storage/cloudflare-r2.provider.ts's Node half of
this same cutover. region_name="auto" is R2's documented placeholder (it
has no AWS-style regions). move() uses S3's synchronous copy_object, unlike
azure_blob_client.py's move() — R2/S3's copy completes within the single
API call, so there's no equivalent of Azure's poll-until-status loop needed.
"""

from __future__ import annotations

from ..config import WorkerConfig


class R2StorageClient:
    def __init__(self, config: WorkerConfig) -> None:
        required = {
            "R2_ACCOUNT_ID": config.r2_account_id,
            "R2_ACCESS_KEY_ID": config.r2_access_key_id,
            "R2_SECRET_ACCESS_KEY": config.r2_secret_access_key,
            "R2_BUCKET_NAME": config.r2_bucket_name,
            "R2_ENDPOINT": config.r2_endpoint,
        }
        missing = [k for k, v in required.items() if not v]
        if missing:
            raise RuntimeError(
                f"R2StorageClient selected (STORAGE_PROVIDER=r2) but missing env vars: "
                f"{', '.join(missing)}. See .env.example."
            )
        self._config = config
        self._client = None  # lazily constructed to avoid the import cost when unused

    def _get_client(self):
        if self._client is None:
            import boto3  # deferred: optional/heavy dependency

            self._client = boto3.client(
                "s3",
                endpoint_url=self._config.r2_endpoint,
                aws_access_key_id=self._config.r2_access_key_id,
                aws_secret_access_key=self._config.r2_secret_access_key,
                region_name="auto",
            )
        return self._client

    def download(self, key: str) -> bytes:
        response = self._get_client().get_object(Bucket=self._config.r2_bucket_name, Key=key)
        return response["Body"].read()

    def upload(self, key: str, data: bytes, content_type: str) -> None:
        self._get_client().put_object(
            Bucket=self._config.r2_bucket_name,
            Key=key,
            Body=data,
            ContentType=content_type,
        )

    def move(self, source_key: str, dest_key: str) -> None:
        client = self._get_client()
        bucket = self._config.r2_bucket_name
        client.copy_object(Bucket=bucket, CopySource={"Bucket": bucket, "Key": source_key}, Key=dest_key)
        client.delete_object(Bucket=bucket, Key=source_key)
