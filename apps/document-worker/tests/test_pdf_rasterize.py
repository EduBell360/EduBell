"""Unit tests for the shared PDF-page rasterizer (extracted out of
azure_foundry_provider.py so pipeline/extract.py's PII-redaction path can
reuse it too — see pdf_rasterize.py's module docstring). Real pymupdf needs
real PDF bytes to parse; mocks pymupdf.open directly (the module imports it
lazily from inside the function, so patching the module's own attribute is
what actually takes effect), mirroring test_azure_foundry_provider.py's
existing style.
"""

from __future__ import annotations

from unittest.mock import MagicMock, patch

from src.pipeline.pdf_rasterize import rasterize_pdf_pages


def _fake_pdf_doc(page_count: int):
    fake_pages = [MagicMock() for _ in range(page_count)]
    for i, page in enumerate(fake_pages):
        page.get_pixmap.return_value.tobytes.return_value = f"page-{i}".encode()
    fake_doc = MagicMock()
    fake_doc.__enter__.return_value = fake_pages
    fake_doc.__exit__.return_value = False
    fake_doc.__iter__.return_value = iter(fake_pages)
    return fake_doc


def test_rasterizes_every_page_up_to_max_pages():
    with patch("pymupdf.open") as mock_pymupdf_open:
        mock_pymupdf_open.return_value = _fake_pdf_doc(page_count=7)
        images = rasterize_pdf_pages(b"fake-pdf-bytes", max_pages=5)

    assert images == [f"page-{i}".encode() for i in range(5)]


def test_rasterizes_fewer_pages_than_the_cap_without_padding():
    with patch("pymupdf.open") as mock_pymupdf_open:
        mock_pymupdf_open.return_value = _fake_pdf_doc(page_count=2)
        images = rasterize_pdf_pages(b"fake-pdf-bytes", max_pages=5)

    assert images == [b"page-0", b"page-1"]


def test_uses_the_given_dpi():
    fake_doc = _fake_pdf_doc(page_count=1)
    with patch("pymupdf.open") as mock_pymupdf_open:
        mock_pymupdf_open.return_value = fake_doc
        rasterize_pdf_pages(b"fake-pdf-bytes", max_pages=5, dpi=300)

    fake_doc.__enter__.return_value[0].get_pixmap.assert_called_once_with(dpi=300)
