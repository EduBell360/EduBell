"""Entrypoint: starts the queue consumer loop and registers handlers.

Part 1 scope: prove the worker boots standalone and is ready to receive
messages on both topics. Part 17 wires a real (still no-op-scan) round trip
for the scan topic — see handlers/scan_requested_handler.py. Real OCR/AI
logic lands in Parts 19-20 — this file deliberately does NOT construct the
OCR/AI providers eagerly (they require vendor credentials that may not exist
yet; see get_ocr_provider / get_ai_provider in providers/*/factory.py).
"""

from __future__ import annotations

import logging
import signal
import sys
from types import FrameType

from .config import load_config
from .handlers import process_requested_handler, scan_requested_handler
from .queue_client.base import DOCUMENT_PROCESS_REQUESTED, DOCUMENT_SCAN_REQUESTED
from .queue_client.factory import get_queue_client

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger = logging.getLogger("edubell.document-worker")


def main() -> None:
    config = load_config()
    logger.info(
        "Starting EduBell document worker (queue_provider=%s, storage_provider=%s, ocr_provider=%s, ai_provider=%s)",
        config.queue_provider,
        config.storage_provider,
        config.ocr_provider,
        config.ai_provider,
    )

    queue_client = get_queue_client(config)
    # scan_requested_handler needs to publish DOCUMENT_SCAN_COMPLETED back
    # onto this same client (Part 17), so it's bound in explicitly rather
    # than reached for via a global/singleton.
    queue_client.subscribe(
        DOCUMENT_SCAN_REQUESTED,
        lambda message: scan_requested_handler.handle(message, queue_client),
    )
    queue_client.subscribe(DOCUMENT_PROCESS_REQUESTED, process_requested_handler.handle)

    logger.info("Listening on '%s' and '%s'.", DOCUMENT_SCAN_REQUESTED, DOCUMENT_PROCESS_REQUESTED)

    def _handle_shutdown(signum: int, frame: FrameType | None) -> None:
        logger.info("Received signal %s — shutting down.", signum)
        stop = getattr(queue_client, "stop", None)
        if callable(stop):
            stop()
        sys.exit(0)

    signal.signal(signal.SIGINT, _handle_shutdown)
    signal.signal(signal.SIGTERM, _handle_shutdown)

    queue_client.run_forever()


if __name__ == "__main__":
    main()
