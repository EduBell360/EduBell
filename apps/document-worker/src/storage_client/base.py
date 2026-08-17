"""StorageClient contract the worker consumes.

Mirrors apps/api/src/providers/storage/storage-provider.interface.ts in
spirit (same quarantine/processing/canonical prefix convention) but is a
separate implementation per Decision D4 — the worker never touches Postgres,
only Storage/Queue/OCR/AI, so it has its own minimal storage client rather
than sharing code with the NestJS StorageProvider.
"""

from __future__ import annotations

from typing import Protocol


class StorageClient(Protocol):
    def download(self, key: str) -> bytes: ...

    def upload(self, key: str, data: bytes, content_type: str) -> None: ...

    def move(self, source_key: str, dest_key: str) -> None: ...


QUARANTINE_PREFIX = "quarantine"
PROCESSING_PREFIX = "processing"
CANONICAL_PREFIX = "canonical"
