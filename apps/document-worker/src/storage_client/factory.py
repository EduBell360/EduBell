from __future__ import annotations

from ..config import WorkerConfig
from .base import StorageClient
from .local_disk_client import LocalDiskStorageClient
from .r2_client import R2StorageClient


def get_storage_client(config: WorkerConfig) -> StorageClient:
    if config.storage_provider == "r2":
        return R2StorageClient(config)
    return LocalDiskStorageClient(config)
