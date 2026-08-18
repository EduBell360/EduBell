"""Filesystem-backed QueueClient — the Python half of Part 17's cross-process
round trip (Decision D4: no code sharing across the Node/Python boundary,
just a mirrored on-disk contract). See
apps/api/src/providers/queue/filesystem-queue.provider.ts for the Node half;
both sides read/write the same {id, body, attemptCount, enqueuedAt}-shaped
JSON envelope into LOCAL_QUEUE_ROOT/<queue_name>/ so a message enqueued by
one process is genuinely visible to the other, unlike LocalQueueClient
(purely in-process, single-process only).
"""

from __future__ import annotations

import json
import logging
import threading
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from ..config import WorkerConfig
from .base import Handler

logger = logging.getLogger(__name__)

POLL_INTERVAL_SECONDS = 0.5


class FileQueueClient:
    def __init__(self, config: WorkerConfig) -> None:
        self._root = Path(config.local_queue_root).resolve()
        self._handlers: dict[str, list[Handler]] = {}
        self._stop_event = threading.Event()

    def subscribe(self, queue_name: str, handler: Handler) -> None:
        self._handlers.setdefault(queue_name, []).append(handler)
        logger.info("Subscribed to queue '%s' (filesystem, root=%s)", queue_name, self._root)

    def publish(self, queue_name: str, payload: dict[str, Any]) -> None:
        envelope = {
            "id": str(uuid.uuid4()),
            "body": payload,
            "attemptCount": 1,
            "enqueuedAt": datetime.now(timezone.utc).isoformat(),
        }
        queue_dir = self._root / queue_name
        queue_dir.mkdir(parents=True, exist_ok=True)
        tmp_path = queue_dir / f".tmp-{envelope['id']}.json"
        final_path = queue_dir / f"{int(time.time() * 1000)}-{envelope['id']}.json"
        tmp_path.write_text(json.dumps(envelope))
        tmp_path.rename(final_path)  # atomic — a poller never sees a half-written file

    def run_forever(self) -> None:
        logger.info("FileQueueClient polling every %.1fs (root=%s)", POLL_INTERVAL_SECONDS, self._root)
        while not self._stop_event.is_set():
            for queue_name in list(self._handlers.keys()):
                self._poll_once(queue_name)
            time.sleep(POLL_INTERVAL_SECONDS)

    def stop(self) -> None:
        self._stop_event.set()

    def _poll_once(self, queue_name: str) -> None:
        queue_dir = self._root / queue_name
        queue_dir.mkdir(parents=True, exist_ok=True)
        failed_dir = queue_dir / ".failed"

        names = sorted(
            p.name
            for p in queue_dir.iterdir()
            if p.is_file() and p.name.endswith(".json") and not p.name.startswith(".tmp-")
        )
        for name in names:
            file_path = queue_dir / name
            try:
                envelope = json.loads(file_path.read_text())
            except (json.JSONDecodeError, FileNotFoundError):
                continue  # still mid-write elsewhere, or already consumed — retry next tick

            try:
                for handler in self._handlers.get(queue_name, []):
                    handler(envelope["body"])
                file_path.unlink(missing_ok=True)
            except Exception:
                # No retry/backoff policy yet — that's a real scan/OCR-failure
                # concern for Part 18+. Dead-letter so a bad message can't
                # wedge the poll loop or be silently reprocessed forever.
                logger.exception(
                    "Handler for '%s' message %s raised — moving to .failed",
                    queue_name,
                    envelope.get("id"),
                )
                failed_dir.mkdir(parents=True, exist_ok=True)
                try:
                    file_path.rename(failed_dir / name)
                except OSError:
                    pass
