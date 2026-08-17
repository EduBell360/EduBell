"""Image/PDF normalization (spec §22). Implemented in Part 18.

Handles HEIC/HEIF -> JPEG conversion, dimension capping, compression-quality
tuning, and PDF page-count re-validation, without compressing so aggressively
that OCR accuracy suffers (spec §22).
"""

from __future__ import annotations


def normalize_image(data: bytes, mime_type: str) -> bytes:
    raise NotImplementedError("Image normalization lands in Part 18.")


def validate_pdf_page_count(data: bytes, max_pages: int) -> int:
    raise NotImplementedError("PDF page-count validation lands in Part 18.")
