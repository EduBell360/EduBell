"""Entrypoint: starts the queue consumer loop and registers handlers.

Part 17 wired a real round trip for the scan topic. Part 18 made the scan
itself real (ClamAV + normalization). Part 19/20 make the process topic real
(OCR -> AI extraction). OCR/AI providers ARE now constructed eagerly here
(unlike earlier parts) because both scan_requested_handler and
process_requested_handler need a live storage client, and process_requested_handler
needs the OCR/AI providers too — constructing them lazily per-message would
be wasteful (e.g. PaddleOCR's model load) and each provider already defers
its own heavy import/model-load internally until first use.
"""

from __future__ import annotations

import logging
import signal
import sys
from types import FrameType

from .config import load_config
from .handlers import process_requested_handler, scan_requested_handler
from .providers.ai.factory import get_ai_provider
from .providers.ocr.factory import get_ocr_provider
from .providers.pii.factory import get_pii_provider
from .queue_client.base import DOCUMENT_PROCESS_REQUESTED, DOCUMENT_SCAN_REQUESTED
from .queue_client.factory import get_queue_client
from .storage_client.factory import get_storage_client

import utils.transport
import utils.session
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
    storage_client = get_storage_client(config)
    ocr_provider = get_ocr_provider(config)
    ai_provider = get_ai_provider(config)
    pii_provider = get_pii_provider(config)

    # Handlers need the queue client (to publish their completion message)
    # and storage/OCR/AI/PII clients — bound in explicitly rather than
    # reached for via a global/singleton.
    queue_client.subscribe(
        DOCUMENT_SCAN_REQUESTED,
        lambda message: scan_requested_handler.handle(message, queue_client, storage_client, config),
    )
    queue_client.subscribe(
        DOCUMENT_PROCESS_REQUESTED,
        lambda message: process_requested_handler.handle(
            message, queue_client, storage_client, ocr_provider, ai_provider, pii_provider, config
        ),
    )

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
