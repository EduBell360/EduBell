"""Handles DOCUMENT_SCAN_REQUESTED messages.

Part 1: logged receipt only. Part 17: a real (still no-op-scan) round trip —
receives the message and republishes DOCUMENT_SCAN_COMPLETED, so NestJS's
DocumentScanCompletionListener can observe the full Node -> Queue -> Python
-> Queue -> Node hop end to end. Part 18 replaces the "no-op" part with a
real ClamAV scan + normalization before republishing.
"""

from __future__ import annotations

import logging
from typing import Any

from ..queue_client.base import DOCUMENT_SCAN_COMPLETED, QueueClient

logger = logging.getLogger(__name__)


def handle(message: dict[str, Any], queue_client: QueueClient) -> None:
    document_id = message.get("documentId")
    logger.info("Received document.scan.requested: %s", {"documentId": document_id})
    logger.info("Scan handling not yet implemented (Part 18) — republishing a no-op completion.")
    queue_client.publish(
        DOCUMENT_SCAN_COMPLETED,
        {
            "documentId": document_id,
            "scanResult": "not_yet_implemented",
        },
    )
