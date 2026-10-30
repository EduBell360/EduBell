"""Blacks out PII regions in an already-OCR'd image using the OCR engine's
per-line bounding boxes (providers/ocr/base.py's OCRLineResult.box), and
returns the matching redacted text — one PII-detection pass covers both,
rather than running redaction twice for the same page.

Shared by both places an image (not raw OCR text alone) is about to reach a
vision-capable AI call: a real low-OCR-confidence image upload
(pipeline/extract.py's main branch), and each rasterized page of a
no-text-layer PDF (pipeline/extract.py's PDF-redaction branch).
"""

from __future__ import annotations

import io
from typing import Any

from ..providers.pii.base import PIIRedactionProvider


def redact_image_with_lines(image_bytes: bytes, ocr_result: dict[str, Any], pii_provider: PIIRedactionProvider) -> tuple[bytes, str]:
    page = ocr_result["pages"][0] if ocr_result["pages"] else None
    lines = page.get("lines") if page else None
    if not lines:
        return image_bytes, (page["text"] if page else "")

    redactions = pii_provider.redact_lines([line["text"] for line in lines])

    redacted_texts: list[str] = []
    boxes_to_black_out: list[list[list[float]]] = []
    for line, redaction in zip(lines, redactions, strict=True):
        redacted_texts.append(redaction["redacted_text"])
        if redaction["entities"] and line.get("box"):
            boxes_to_black_out.append(line["box"])

    redacted_text = "\n".join(redacted_texts)
    if not boxes_to_black_out:
        return image_bytes, redacted_text

    return _black_out_boxes(image_bytes, boxes_to_black_out), redacted_text


def _black_out_boxes(image_bytes: bytes, boxes: list[list[list[float]]]) -> bytes:
    from PIL import (  # deferred: only needed when a redaction actually fires
        Image,
        ImageDraw,
    )

    image = Image.open(io.BytesIO(image_bytes))
    image_format = image.format or "PNG"
    image = image.convert("RGB")
    draw = ImageDraw.Draw(image)
    for box in boxes:
        draw.polygon([(point[0], point[1]) for point in box], fill="black")

    buffer = io.BytesIO()
    image.save(buffer, format=image_format)
    return buffer.getvalue()
