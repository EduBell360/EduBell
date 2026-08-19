"""OCR -> AI classification/extraction orchestration (spec §23, §25-27, §30).

Calls the configured OCRProvider, branches HIGH/LOW confidence per spec §25,
then calls the configured AIProvider to produce schema-validated candidate
events for NestJS's business-rules engine (Part 21) — AI is never the final
authority (spec §27, Business Rule 5).
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

from ..providers.ai.base import AIProvider
from ..providers.ai.prompts import PROMPT_VERSION
from ..providers.ocr.base import OCRProvider

logger = logging.getLogger(__name__)


def extract_candidate_events(
    file_path: str,
    mime_type: str,
    ocr_provider: OCRProvider,
    ai_provider: AIProvider,
    ocr_confidence_threshold: float,
    context: dict[str, Any],
) -> dict[str, Any]:
    ocr_result = ocr_provider.extract_text(file_path, mime_type)
    combined_text = "\n\n".join(f"[Page {page['page_number']}]\n{page['text']}" for page in ocr_result["pages"] if page["text"])

    if ocr_result["overall_confidence"] >= ocr_confidence_threshold:
        logger.info(
            "OCR confidence HIGH (%.2f >= %.2f) — using text-based classification/extraction (spec §25).",
            ocr_result["overall_confidence"],
            ocr_confidence_threshold,
        )
        ai_result = ai_provider.classify_and_extract(PROMPT_VERSION, combined_text, context)
    else:
        logger.info(
            "OCR confidence LOW (%.2f < %.2f) — falling back to vision-based extraction (spec §25).",
            ocr_result["overall_confidence"],
            ocr_confidence_threshold,
        )
        document_bytes = Path(file_path).read_bytes()
        ai_result = ai_provider.classify_and_extract(
            PROMPT_VERSION,
            combined_text,
            context,
            document_bytes=document_bytes,
            mime_type=mime_type,
        )

    return {"ocr": ocr_result, "ai": ai_result}
