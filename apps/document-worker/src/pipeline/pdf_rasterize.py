"""Shared PDF-page rasterization (PyMuPDF). Extracted out of
providers/ai/azure_foundry_provider.py (which needs this to send PDF pages as
images to a vision-only chat-completions endpoint) so the PII-redaction path
below can reuse the exact same rasterization instead of a second copy
drifting out of sync in DPI/quality tuning.

Used by two callers with two different page caps: AzureFoundryProvider caps
at PDF_VISION_MAX_PAGES (cost control on what's actually sent to the AI);
the redaction path (pipeline/extract.py, for a PDF with no embedded text
layer) should redact every page whose text might contain PII, not just the
first few an AI vision call would see, so max_pages is a parameter here, not
a hardcoded constant.
"""

from __future__ import annotations

# Text-legibility/image-token-cost tradeoff for rasterized pages -- higher
# DPI means more image tokens billed per page for marginal legibility gain
# past this point. Shared default; callers may override.
DEFAULT_RASTER_DPI = 150


def rasterize_pdf_pages(document_bytes: bytes, max_pages: int, dpi: int = DEFAULT_RASTER_DPI) -> list[bytes]:
    import pymupdf  # deferred: optional/heavy dependency, only needed on this path

    images: list[bytes] = []
    with pymupdf.open(stream=document_bytes, filetype="pdf") as doc:
        for page in list(doc)[:max_pages]:
            pixmap = page.get_pixmap(dpi=dpi)
            images.append(pixmap.tobytes(output="png"))
    return images
