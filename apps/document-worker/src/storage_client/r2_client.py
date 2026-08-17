"""Real Cloudflare R2 StorageClient (S3-compatible API, spec §21).

Code-complete once boto3 is installed (see pyproject.toml [storage] extra)
and R2_* env vars are set. Implemented fully in Part 18/19 alongside the
malware-scan/normalization and OCR stages that need it.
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

    def download(self, key: str) -> bytes:
        raise NotImplementedError("R2StorageClient.download lands in Part 18.")

    def upload(self, key: str, data: bytes, content_type: str) -> None:
        raise NotImplementedError("R2StorageClient.upload lands in Part 18.")

    def move(self, source_key: str, dest_key: str) -> None:
        raise NotImplementedError("R2StorageClient.move lands in Part 18.")
