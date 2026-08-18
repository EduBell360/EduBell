"""Part 17: scan_requested_handler must republish DOCUMENT_SCAN_COMPLETED —
this is the "no-op scan" half of the round trip NestJS's
DocumentScanCompletionListener listens for.
"""

from __future__ import annotations

from src.handlers import scan_requested_handler
from src.queue_client.base import DOCUMENT_SCAN_COMPLETED


class _RecordingQueueClient:
    def __init__(self) -> None:
        self.published: list[tuple[str, dict]] = []

    def subscribe(self, queue_name, handler):  # pragma: no cover - unused here
        raise NotImplementedError

    def publish(self, queue_name, payload) -> None:
        self.published.append((queue_name, payload))

    def run_forever(self) -> None:  # pragma: no cover - unused here
        raise NotImplementedError


def test_republishes_document_scan_completed_with_the_same_document_id():
    queue_client = _RecordingQueueClient()

    scan_requested_handler.handle({"documentId": "doc-1"}, queue_client)

    assert len(queue_client.published) == 1
    queue_name, payload = queue_client.published[0]
    assert queue_name == DOCUMENT_SCAN_COMPLETED
    assert payload["documentId"] == "doc-1"
    assert payload["scanResult"] == "not_yet_implemented"
