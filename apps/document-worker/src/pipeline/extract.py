"""OCR -> AI classification/extraction orchestration (spec §23, §25-27, §30).

Calls the configured OCRProvider, branches HIGH/LOW confidence per spec §25,
then calls the configured AIProvider to produce schema-validated candidate
events for NestJS's business-rules engine (Part 21) — AI is never the final
authority (spec §27, Business Rule 5).

A PII-redaction pass (privacy/compliance requirement, added alongside this
docstring's original three concerns) runs on every branch, right after OCR
and before the AI call — the single choke point both the text-only and
vision-fallback paths funnel through. `format_known_children`'s preamble
(providers/ai/prompts.py) is untouched by this: it's built by our own
trusted code from the account's own DB record, never from text this
pipeline OCR'd off the uploaded document, so it's a different data flow
entirely and is appended by each AI provider itself, not through here.
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

from ..providers.ai.base import AIProvider
from ..providers.ai.prompts import PROMPT_VERSION
from ..providers.ocr.base import OCRProvider
from ..providers.pii.base import PIIRedactionProvider
from .pdf_rasterize import rasterize_pdf_pages
from .redact_image import redact_image_with_lines

logger = logging.getLogger(__name__)

PDF_MIME_TYPE = "application/pdf"


def _redact_text(text: str, pii_provider: PIIRedactionProvider) -> str:
    """Redact a multi-line block of already-joined text (no associated image
    / bounding boxes — used on the text-only, no-vision-fallback path)."""
    if not text:
        return text
    lines = text.split("\n")
    non_empty_indices = [i for i, line in enumerate(lines) if line.strip()]
    if not non_empty_indices:
        return text
    redactions = pii_provider.redact_lines([lines[i] for i in non_empty_indices])
    result = list(lines)
    for idx, redaction in zip(non_empty_indices, redactions, strict=True):
        result[idx] = redaction["redacted_text"]
    return "\n".join(result)


def extract_candidate_events_from_text(
    text: str,
    ai_provider: AIProvider,
    pii_provider: PIIRedactionProvider,
    context: dict[str, Any],
) -> dict[str, Any]:
    """Paste-text entry point — no OCR, no images, so there's no confidence
    score to evaluate; mirrors extract_candidate_events's HIGH-confidence
    text branch exactly, reusing _redact_text as-is."""
    redacted_text = _redact_text(text, pii_provider)
    ai_result = ai_provider.classify_and_extract(PROMPT_VERSION, redacted_text, context)
    return {"ocr": {"overall_confidence": 1.0, "pages": []}, "ai": ai_result}


def _is_pdf_with_no_text_layer(mime_type: str, ocr_result: dict[str, Any]) -> bool:
    pages = ocr_result["pages"]
    return mime_type == PDF_MIME_TYPE and bool(pages) and all(not page["text"] for page in pages)


def extract_candidate_events(
    file_path: str,
    mime_type: str,
    ocr_provider: OCRProvider,
    ai_provider: AIProvider,
    pii_provider: PIIRedactionProvider,
    ocr_confidence_threshold: float,
    max_pdf_pages: int,
    context: dict[str, Any],
) -> dict[str, Any]:
    ocr_result = ocr_provider.extract_text(file_path, mime_type)

    if _is_pdf_with_no_text_layer(mime_type, ocr_result):
        # Gap case: today this worker never rasterizes/OCRs a no-text-layer
        # PDF itself (Claude reads it natively; Azure Foundry rasterizes
        # internally) — closing the redaction gap here means doing that
        # rasterize+OCR ourselves, purely so PII can be found and blacked
        # out before either provider ever sees the page images.
        logger.info("PDF has no embedded text layer — rasterizing + OCR'ing each page for redaction before vision fallback.")
        document_bytes = Path(file_path).read_bytes()
        page_images = rasterize_pdf_pages(document_bytes, max_pages=max_pdf_pages)
        redacted_pages: list[bytes] = []
        page_texts: list[str] = []
        for page_image in page_images:
            page_ocr = ocr_provider.extract_text_from_image_bytes(page_image)
            redacted_image, redacted_text = redact_image_with_lines(page_image, page_ocr, pii_provider)
            redacted_pages.append(redacted_image)
            page_texts.append(redacted_text)
        combined_text = "\n\n".join(f"[Page {i + 1}]\n{text}" for i, text in enumerate(page_texts) if text)
        ai_result = ai_provider.classify_and_extract(
            PROMPT_VERSION,
            combined_text,
            context,
            document_bytes=redacted_pages,
            mime_type=mime_type,
        )
        return {"ocr": ocr_result, "ai": ai_result}

    combined_text = "\n\n".join(f"[Page {page['page_number']}]\n{page['text']}" for page in ocr_result["pages"] if page["text"])

    if ocr_result["overall_confidence"] >= ocr_confidence_threshold:
        logger.info(
            "OCR confidence HIGH (%.2f >= %.2f) — using text-based classification/extraction (spec §25).",
            ocr_result["overall_confidence"],
            ocr_confidence_threshold,
        )
        redacted_text = _redact_text(combined_text, pii_provider)
        ai_result = ai_provider.classify_and_extract(PROMPT_VERSION, redacted_text, context)
    else:
        logger.info(
            "OCR confidence LOW (%.2f < %.2f) — falling back to vision-based extraction (spec §25).",
            ocr_result["overall_confidence"],
            ocr_confidence_threshold,
        )
        document_bytes = Path(file_path).read_bytes()
        page = ocr_result["pages"][0] if ocr_result["pages"] else None
        if page is not None and page.get("lines") and mime_type != PDF_MIME_TYPE:
            # Real image (JPEG/PNG/HEIC) with per-line boxes available —
            # redact both the accompanying text and the image itself before
            # either goes to the vision-capable AI call.
            document_bytes, redacted_text = redact_image_with_lines(document_bytes, ocr_result, pii_provider)
        else:
            # A PDF that has *some* text layer but still scored low
            # confidence overall (rare) — no per-line boxes exist for this
            # path (pypdf's text-layer read has no box concept), so only the
            # accompanying text can be redacted; the raw PDF bytes still go
            # to the AI's native PDF handling unchanged, same as today.
            redacted_text = _redact_text(combined_text, pii_provider)
        ai_result = ai_provider.classify_and_extract(
            PROMPT_VERSION,
            redacted_text,
            context,
            document_bytes=document_bytes,
            mime_type=mime_type,
        )

    return {"ocr": ocr_result, "ai": ai_result}
