"""Real Azure Blob Storage StorageClient (Phase 4 of the Azure production
plan). A `key` here (e.g. "quarantine/acc-1/doc-1.pdf") is the blob name
within one shared container (AZURE_STORAGE_CONTAINER_NAME) — same
quarantine/processing/canonical prefix convention as every other
StorageClient/StorageProvider in this codebase (see base.py's module
docstring), just backed by Azure instead of R2 or the local disk.

move() is a server-side copy + delete (the bytes never round-trip through
this process) — mirrors
apps/api/src/providers/storage/azure-blob-storage.provider.ts's copy()
method, which is Node's half of the identical quarantine -> canonical
relocation (spec §21). Copy is asynchronous on Azure's side even for small
blobs, so this polls get_blob_properties().copy.status until it's no
longer "pending" rather than returning before the copy has genuinely
finished, which callers depend on.
"""

from __future__ import annotations

import time

from ..config import WorkerConfig

COPY_POLL_INTERVAL_SECONDS = 0.5
COPY_POLL_TIMEOUT_SECONDS = 30.0


class AzureBlobStorageClient:
    def __init__(self, config: WorkerConfig) -> None:
        required = {
            "AZURE_STORAGE_CONNECTION_STRING": config.azure_storage_connection_string,
            "AZURE_STORAGE_CONTAINER_NAME": config.azure_storage_container_name,
        }
        missing = [k for k, v in required.items() if not v]
        if missing:
            raise RuntimeError(
                f"AzureBlobStorageClient selected (STORAGE_PROVIDER=azure-blob) but missing env vars: "
                f"{', '.join(missing)}. See .env.example."
            )
        self._config = config
        self._client = None  # lazily constructed to avoid the import cost when unused

    def _get_container_client(self):
        if self._client is None:
            from azure.storage.blob import (
                BlobServiceClient,  # deferred: optional/heavy dependency
            )

            service_client = BlobServiceClient.from_connection_string(self._config.azure_storage_connection_string)
            self._client = service_client.get_container_client(self._config.azure_storage_container_name)
        return self._client

    def download(self, key: str) -> bytes:
        blob_client = self._get_container_client().get_blob_client(key)
        return blob_client.download_blob().readall()

    def upload(self, key: str, data: bytes, content_type: str) -> None:
        from azure.storage.blob import ContentSettings

        blob_client = self._get_container_client().get_blob_client(key)
        blob_client.upload_blob(data, overwrite=True, content_settings=ContentSettings(content_type=content_type))

    def move(self, source_key: str, dest_key: str) -> None:
        container = self._get_container_client()
        source_client = container.get_blob_client(source_key)
        dest_client = container.get_blob_client(dest_key)

        dest_client.start_copy_from_url(source_client.url)
        deadline = time.monotonic() + COPY_POLL_TIMEOUT_SECONDS
        while True:
            copy_status = dest_client.get_blob_properties().copy.status
            if copy_status == "success":
                break
            if copy_status in ("failed", "aborted"):
                raise RuntimeError(f"Azure Blob copy from '{source_key}' to '{dest_key}' {copy_status}.")
            if time.monotonic() > deadline:
                raise TimeoutError(f"Azure Blob copy from '{source_key}' to '{dest_key}' did not finish within {COPY_POLL_TIMEOUT_SECONDS}s.")
            time.sleep(COPY_POLL_INTERVAL_SECONDS)

        source_client.delete_blob()
