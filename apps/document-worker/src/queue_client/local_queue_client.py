"""Dev-only in-process QueueClient.

Part 1 scope: proves the worker can start, register handlers, and run its
consume loop without any external broker. Genuine cross-process delivery
from the NestJS API's own (also in-process, see
apps/api/src/providers/queue/local-in-process-queue.provider.ts) dev queue
is wired for real in Part 17 (a shared local transport — e.g. filesystem-
backed — replaces both in-process stand-ins for local end-to-end testing).
"""

from __future__ import annotations

import logging
import threading
import time
from typing import Any

from .base import Handler

logger = logging.getLogger(__name__)


class LocalQueueClient:
    def __init__(self) -> None:
        self._handlers: dict[str, list[Handler]] = {}
        self._stop_event = threading.Event()

    def subscribe(self, queue_name: str, handler: Handler) -> None:
        self._handlers.setdefault(queue_name, []).append(handler)
        logger.info("Subscribed to queue '%s'", queue_name)

    def publish(self, queue_name: str, payload: dict[str, Any]) -> None:
        handlers = self._handlers.get(queue_name, [])
        if not handlers:
            logger.warning("No subscriber for queue '%s' — message dropped.", queue_name)
            return
        for handler in handlers:
            handler(payload)

    def run_forever(self) -> None:
        logger.info("LocalQueueClient running (dev mode) — waiting for messages.")
        while not self._stop_event.is_set():
            time.sleep(1)

    def stop(self) -> None:
        self._stop_event.set()
