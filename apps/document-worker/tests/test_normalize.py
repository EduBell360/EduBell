from __future__ import annotations

import io

import pytest
from PIL import Image
from pypdf import PdfWriter

from src.pipeline import normalize


def _make_jpeg(width: int, height: int) -> bytes:
    image = Image.new("RGB", (width, height), color=(200, 50, 50))
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG")
    return buffer.getvalue()


def _make_pdf(page_count: int) -> bytes:
    writer = PdfWriter()
    for _ in range(page_count):
        writer.add_blank_page(width=200, height=200)
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


def test_normalize_image_caps_max_dimension():
    data = _make_jpeg(6000, 3000)
    result = normalize.normalize_image(data, "image/jpeg", max_dimension_px=1000, jpeg_quality=85)

    normalized = Image.open(io.BytesIO(result))
    assert normalized.format == "JPEG"
    assert max(normalized.size) <= 1000
    # aspect ratio preserved (2:1 in, 2:1 out)
    assert normalized.size[0] == 2 * normalized.size[1]


def test_normalize_image_never_upscales_a_smaller_image():
    data = _make_jpeg(400, 300)
    result = normalize.normalize_image(data, "image/jpeg", max_dimension_px=4000, jpeg_quality=85)

    normalized = Image.open(io.BytesIO(result))
    assert normalized.size == (400, 300)


def test_normalize_image_converts_png_to_jpeg():
    image = Image.new("RGBA", (100, 100), color=(0, 255, 0, 255))
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")

    result = normalize.normalize_image(buffer.getvalue(), "image/png", max_dimension_px=4000, jpeg_quality=85)

    normalized = Image.open(io.BytesIO(result))
    assert normalized.format == "JPEG"
    assert normalized.mode == "RGB"


def test_normalize_heic_raises_a_readable_error_without_pyheif_installed():
    # This sandbox has no system libheif, so pyheif can't be installed —
    # this test documents that gap explicitly rather than silently skipping
    # HEIC coverage (see normalize.py's _load_heic docstring/comment).
    with pytest.raises(RuntimeError, match="pyheif"):
        normalize.normalize_image(b"not real heic bytes", "image/heic", max_dimension_px=4000, jpeg_quality=85)


def test_validate_pdf_page_count_returns_the_real_count():
    data = _make_pdf(3)
    assert normalize.validate_pdf_page_count(data, max_pages=30) == 3


def test_validate_pdf_page_count_rejects_over_the_limit():
    data = _make_pdf(5)
    with pytest.raises(ValueError, match="5 pages"):
        normalize.validate_pdf_page_count(data, max_pages=3)
