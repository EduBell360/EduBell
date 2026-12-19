"""PDF-page rasterization (PyMuPDF), used by pipeline/extract.py to OCR and
redact each page of a PDF that has no embedded text layer.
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
