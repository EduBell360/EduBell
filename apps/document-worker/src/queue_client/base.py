"""QueueClient contract the worker consumes.

This is the Python-side half of the queue boundary (Decision D4): NestJS
enqueues via its own QueueProvider (apps/api/src/providers/queue), the worker
consumes via this client. No code is shared across the runtimes — only the
topic names and message-shape contract are mirrored by convention.
"""

from __future__ import annotations

from typing import Any, Callable, Protocol

Handler = Callable[[dict[str, Any]], None]


class QueueClient(Protocol):
    def subscribe(self, queue_name: str, handler: Handler) -> None: ...

    def publish(self, queue_name: str, payload: dict[str, Any]) -> None: ...

    def run_forever(self) -> None: ...


# Topic names — must match apps/api/src/providers/queue/queue-provider.interface.ts
# QUEUE_NAMES exactly (Decision D4's 3-hop pipeline).
DOCUMENT_SCAN_REQUESTED = "document.scan.requested"
DOCUMENT_SCAN_COMPLETED = "document.scan.completed"
DOCUMENT_PROCESS_REQUESTED = "document.process.requested"
DOCUMENT_PROCESS_COMPLETED = "document.process.completed"
