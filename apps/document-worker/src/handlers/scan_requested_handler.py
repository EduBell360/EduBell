"""Handles DOCUMENT_SCAN_REQUESTED messages.

Part 18: the real (still-no-op-on-content) pipeline — download the
quarantined bytes, scan them with ClamAV, and if clean, normalize (images)
or pass through (PDFs) into a `processing/` storage key before republishing
DOCUMENT_SCAN_COMPLETED. NestJS's DocumentScanCompletionListener applies the
resulting QUARANTINED -> READY_FOR_PROCESSING/REJECTED/FAILED transition —
this handler never touches Postgres itself (Decision D4).
"""

from __future__ import annotations

import logging
from typing import Any

from ..config import WorkerConfig
from ..pipeline import malware_scan, normalize
from ..queue_client.base import DOCUMENT_SCAN_COMPLETED, QueueClient
from ..storage_client.base import PROCESSING_PREFIX, StorageClient

logger = logging.getLogger(__name__)

PDF_MIME_TYPE = "application/pdf"


def handle(
    message: dict[str, Any],
    queue_client: QueueClient,
    storage_client: StorageClient,
    config: WorkerConfig,
) -> None:
    document_id = message.get("documentId")
    account_id = message.get("accountId")
    storage_key_quarantine = message.get("storageKeyQuarantine")
    mime_type = message.get("mimeType")
    logger.info("Received document.scan.requested: %s", {"documentId": document_id})

    try:
        data = storage_client.download(storage_key_quarantine)

        verdict = malware_scan.scan(data, config.clamav_host, config.clamav_port)
        if not verdict["clean"]:
            logger.warning("Document %s failed the malware scan (signature=%s)", document_id, verdict["signature"])
            queue_client.publish(
                DOCUMENT_SCAN_COMPLETED,
                {
                    "documentId": document_id,
                    "accountId": account_id,
                    "scanResult": "INFECTED",
                    "reason": f"Malware detected: {verdict['signature']}",
                },
            )
            return

        page_count = None
        if mime_type == PDF_MIME_TYPE:
            # Passes through unchanged (spec §22) — only re-validated, as
            # defense in depth against Rule 15, not recompressed.
            page_count = normalize.validate_pdf_page_count(data, config.upload_max_pdf_pages)
            processed_data = data
            content_type = PDF_MIME_TYPE
            extension = "pdf"
        else:
            processed_data = normalize.normalize_image(data, mime_type, config.normalize_max_dimension_px, config.normalize_jpeg_quality)
            content_type = "image/jpeg"
            extension = "jpg"

        storage_key_processing = f"{PROCESSING_PREFIX}/{account_id}/{document_id}.{extension}"
        storage_client.upload(storage_key_processing, processed_data, content_type)

        logger.info("Document %s scanned clean and normalized -> %s", document_id, storage_key_processing)
        queue_client.publish(
            DOCUMENT_SCAN_COMPLETED,
            {
                "documentId": document_id,
                "accountId": account_id,
                "scanResult": "CLEAN",
                "storageKeyProcessing": storage_key_processing,
                "mimeType": content_type,
                "pageCount": page_count,
            },
        )
    except Exception as exc:  # noqa: BLE001 - a failure here must still produce a completion message
        logger.exception("Scan pipeline failed for document %s", document_id)
        queue_client.publish(
            DOCUMENT_SCAN_COMPLETED,
            {
                "documentId": document_id,
                "accountId": account_id,
                "scanResult": "FAILED",
                "reason": str(exc),
            },
        )
