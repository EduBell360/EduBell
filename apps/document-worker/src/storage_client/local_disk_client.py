"""Dev-only StorageClient backing onto the same local filesystem root the
NestJS LocalDiskStorageProvider writes to (LOCAL_STORAGE_ROOT), so a document
uploaded via the API can actually be read by the worker in local dev without
any Cloudflare R2 account (user decision: mock everything for now).
"""

from __future__ import annotations

import os
import shutil

from ..config import WorkerConfig


class LocalDiskStorageClient:
    def __init__(self, config: WorkerConfig) -> None:
        self._root = os.path.abspath(config.local_storage_root)

    def _resolve(self, key: str) -> str:
        return os.path.join(self._root, key)

    def download(self, key: str) -> bytes:
        with open(self._resolve(key), "rb") as f:
            return f.read()

    def upload(self, key: str, data: bytes, content_type: str) -> None:
        path = self._resolve(key)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as f:
            f.write(data)

    def move(self, source_key: str, dest_key: str) -> None:
        dest_path = self._resolve(dest_key)
        os.makedirs(os.path.dirname(dest_path), exist_ok=True)
        shutil.move(self._resolve(source_key), dest_path)
