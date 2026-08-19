"""PaddleOCRProvider's PDF branch reads the embedded text layer via pypdf and
never touches the paddleocr package — this test exercises it for real
without needing paddleocr/paddlepaddle installed. The image branch (real
PaddleOCR inference) is credential/dependency-gated like ClaudeProvider/
CloudflareR2Provider and isn't exercised here.
"""

from __future__ import annotations

from pypdf import PdfWriter

from src.providers.ocr.paddle_ocr_provider import PaddleOCRProvider


def _write_pdf(tmp_path, page_count: int):
    writer = PdfWriter()
    for _ in range(page_count):
        writer.add_blank_page(width=200, height=200)
    path = tmp_path / "doc.pdf"
    with open(path, "wb") as f:
        writer.write(f)
    return str(path)


def test_pdf_with_no_text_layer_yields_zero_confidence_pages(tmp_path):
    # A blank-page PDF has no embedded text at all — this is the "scanned
    # image, no text layer" case that should route to vision fallback.
    file_path = _write_pdf(tmp_path, page_count=2)

    provider = PaddleOCRProvider()
    result = provider.extract_text(file_path, "application/pdf")

    assert len(result["pages"]) == 2
    assert all(page["confidence"] == 0.0 for page in result["pages"])
    assert result["overall_confidence"] == 0.0
    assert result["language_detected"] is None


def test_pdf_with_a_real_text_layer_yields_full_confidence(tmp_path):
    # pypdf's add_blank_page has no text-insertion API on its own; build a
    # minimal-but-valid PDF (real xref table, correct byte offsets) with an
    # actual content stream containing real text instead.
    file_path = tmp_path / "text.pdf"
    file_path.write_bytes(_minimal_pdf_with_text("Exam on Friday"))

    provider = PaddleOCRProvider()
    result = provider.extract_text(str(file_path), "application/pdf")

    assert result["pages"][0]["confidence"] == 1.0
    assert "Exam on Friday" in result["pages"][0]["text"]
    assert result["overall_confidence"] == 1.0


def _minimal_pdf_with_text(text: str) -> bytes:
    """Hand-builds a syntactically-correct one-page PDF with a real text
    content stream — pypdf's own writer has no text-insertion API, and this
    test needs a page with genuine embedded text (not a blank page) to
    exercise the "text layer present" branch.
    """
    content_stream = f"BT /F1 24 Tf 10 100 Td ({text}) Tj ET".encode("ascii")
    objects = [
        b"<</Type/Catalog/Pages 2 0 R>>",
        b"<</Type/Pages/Kids[3 0 R]/Count 1>>",
        b"<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]/Resources<</Font<</F1 5 0 R>>>>/Contents 4 0 R>>",
        b"<</Length " + str(len(content_stream)).encode("ascii") + b">>\nstream\n" + content_stream + b"\nendstream",
        b"<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
    ]

    body = bytearray(b"%PDF-1.4\n")
    offsets = [0]  # object 0 is the free-list head, never used
    for index, obj in enumerate(objects, start=1):
        offsets.append(len(body))
        body += f"{index} 0 obj".encode("ascii") + obj + b"endobj\n"

    xref_offset = len(body)
    body += f"xref\n0 {len(objects) + 1}\n".encode("ascii")
    body += b"0000000000 65535 f \n"
    for offset in offsets[1:]:
        body += f"{offset:010d} 00000 n \n".encode("ascii")
    body += f"trailer<</Size {len(objects) + 1}/Root 1 0 R>>\n".encode("ascii")
    body += f"startxref\n{xref_offset}\n%%EOF".encode("ascii")
    return bytes(body)
