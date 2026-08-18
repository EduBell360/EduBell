"""Image/PDF normalization (spec §22).

Handles HEIC/HEIF -> JPEG conversion, dimension capping, and compression-
quality tuning for images. PDFs deliberately pass through unchanged (spec
§22: "Do not blindly recompress if it damages readability") — only their
page count is re-validated here, as defense in depth against Rule 15
("never trust uploaded content") even though the upload API already
enforced UPLOAD_MAX_PDF_PAGES once.
"""

from __future__ import annotations

import io

from PIL import Image

HEIC_MIME_TYPES = {"image/heic", "image/heif"}


def normalize_image(data: bytes, mime_type: str, max_dimension_px: int, jpeg_quality: int) -> bytes:
    image = _load_heic(data) if mime_type in HEIC_MIME_TYPES else Image.open(io.BytesIO(data))
    # JPEG has no alpha channel, and this also flattens HEIC's occasional
    # non-RGB color modes to something every downstream consumer (OCR,
    # Claude vision) can read uniformly.
    image = image.convert("RGB")
    # thumbnail() only ever downsizes (never upscales a smaller image) and
    # preserves aspect ratio — exactly "maximum dimensions", not a forced
    # fixed size (spec §22).
    image.thumbnail((max_dimension_px, max_dimension_px), Image.Resampling.LANCZOS)

    buffer = io.BytesIO()
    image.save(buffer, format="JPEG", quality=jpeg_quality)
    return buffer.getvalue()


def _load_heic(data: bytes) -> Image.Image:
    try:
        import pyheif  # deferred: heavy, and needs the system libheif library
    except ImportError as exc:
        raise RuntimeError(
            "Received a HEIC/HEIF file but pyheif (and the system libheif "
            "library it wraps) is not installed in this environment. The "
            "worker's Docker image installs libheif at build time — see "
            "apps/document-worker/Dockerfile.",
        ) from exc

    heif_file = pyheif.read(data)
    return Image.frombytes(heif_file.mode, heif_file.size, heif_file.data, "raw", heif_file.mode, heif_file.stride)


def validate_pdf_page_count(data: bytes, max_pages: int) -> int:
    from pypdf import PdfReader  # deferred: not needed on the (more common) image path

    reader = PdfReader(io.BytesIO(data))
    count = len(reader.pages)
    if count > max_pages:
        raise ValueError(f"PDF has {count} pages, exceeding the {max_pages}-page limit.")
    return count
