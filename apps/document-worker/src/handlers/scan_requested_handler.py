"""Handles DOCUMENT_SCAN_REQUESTED messages.

Part 1: logs receipt only, to prove the queue plumbing is wired end to end.
Part 17 makes this a real (still no-op-scan) round trip that republishes
DOCUMENT_SCAN_COMPLETED. Part 18 adds the real ClamAV scan + normalization.
"""

from __future__ import annotations

import logging
from typing import Any

logger = logging.getLogger(__name__)


def handle(message: dict[str, Any]) -> None:
    logger.info("Received document.scan.requested: %s", {"documentId": message.get("documentId")})
    logger.info("Scan handling not yet implemented — see Part 17/18.")
