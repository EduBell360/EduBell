"""Handles DOCUMENT_PROCESS_REQUESTED messages.

Part 1: logs receipt only. Part 19/20 add the real OCR -> AI classification/
extraction pipeline, publishing DOCUMENT_PROCESS_COMPLETED with candidate
events for NestJS's business-rules engine (Part 21) to validate and persist.
"""

from __future__ import annotations

import logging
from typing import Any

logger = logging.getLogger(__name__)


def handle(message: dict[str, Any]) -> None:
    logger.info("Received document.process.requested: %s", {"documentId": message.get("documentId")})
    logger.info("Process handling not yet implemented — see Part 19/20.")
