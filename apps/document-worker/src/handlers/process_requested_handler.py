"""Handles DOCUMENT_PROCESS_REQUESTED messages.

Part 19/20: downloads the normalized document, runs it through the OCR ->
AI extraction pipeline (pipeline/extract.py), and republishes
DOCUMENT_PROCESS_COMPLETED with schema-validated candidate events for
NestJS's business-rules engine (Part 21) to child-match, confidence-score,
and persist — this handler never decides what becomes a database Event
(Business Rule 5).
"""

from __future__ import annotations

import logging
import tempfile
from typing import Any

from ..config import WorkerConfig
from ..pipeline.extract import extract_candidate_events, extract_candidate_events_from_text
from ..providers.ai.base import AIProvider
from ..providers.ocr.base import OCRProvider
from ..providers.pii.base import PIIRedactionProvider
from ..queue_client.base import DOCUMENT_PROCESS_COMPLETED, QueueClient
from ..storage_client.base import StorageClient

logger = logging.getLogger(__name__)

PDF_MIME_TYPE = "application/pdf"


def handle(
    message: dict[str, Any],
    queue_client: QueueClient,
    storage_client: StorageClient,
    ocr_provider: OCRProvider,
    ai_provider: AIProvider,
    pii_provider: PIIRedactionProvider,
    config: WorkerConfig,
) -> None:
    document_id = message.get("documentId")
    account_id = message.get("accountId")
    raw_text = message.get("rawText")
    storage_key_processing = message.get("storageKeyProcessing")
    mime_type = message.get("mimeType")
    children = message.get("children") or []
    logger.info("Received document.process.requested: %s", {"documentId": document_id})

    try:
        if raw_text:
            # Paste-text feature: no file behind this document at all —
            # skip the storage download/tempfile dance entirely.
            result = extract_candidate_events_from_text(
                raw_text,
                ai_provider,
                pii_provider,
                context={"documentId": document_id, "accountId": account_id, "children": children},
            )
        else:
            data = storage_client.download(storage_key_processing)
            suffix = ".pdf" if mime_type == PDF_MIME_TYPE else ".jpg"
            with tempfile.NamedTemporaryFile(suffix=suffix) as tmp:
                tmp.write(data)
                tmp.flush()
                result = extract_candidate_events(
                    tmp.name,
                    mime_type,
                    ocr_provider,
                    ai_provider,
                    pii_provider,
                    config.ocr_confidence_threshold,
                    config.upload_max_pdf_pages,
                    context={"documentId": document_id, "accountId": account_id, "children": children},
                )

        ai_result = result["ai"]
        logger.info(
            "Document %s processed: isAcademicallyRelevant=%s, %d candidate event(s)",
            document_id,
            ai_result.get("isAcademicallyRelevant"),
            len(ai_result.get("events", [])),
        )
        queue_client.publish(
            DOCUMENT_PROCESS_COMPLETED,
            {
                "documentId": document_id,
                "accountId": account_id,
                "status": "COMPLETED",
                "ocrConfidence": result["ocr"]["overall_confidence"],
                "isAcademicallyRelevant": ai_result.get("isAcademicallyRelevant", False),
                "events": ai_result.get("events", []),
                "aiModel": ai_result.get("model"),
                "aiPromptVersion": ai_result.get("promptVersion"),
            },
        )
    except Exception as exc:
        logger.exception("Process pipeline failed for document %s", document_id)
        queue_client.publish(
            DOCUMENT_PROCESS_COMPLETED,
            {
                "documentId": document_id,
                "accountId": account_id,
                "status": "FAILED",
                "reason": str(exc),
            },
        )
