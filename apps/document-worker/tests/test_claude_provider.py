"""ClaudeProvider had zero unit tests before this file (confirmed while
building PII redaction) — this both regression-proofs its existing native
multi-page-PDF-in-one-block behavior and covers the new behavior this
feature adds: document_bytes arriving as a list[bytes] (the PII-redaction
path's rasterized+redacted PDF pages) must become N separate image blocks
rather than one native "document" block, since a redacted page is a PNG
image, not a PDF anymore. Mocks anthropic.Anthropic directly (the provider
imports it lazily from inside its own method, so patching the module's own
attribute is what actually takes effect).
"""

from __future__ import annotations

import base64
from unittest.mock import MagicMock, patch

import pytest

from src.config import WorkerConfig
from src.providers.ai.claude_provider import ClaudeProvider


def _config(claude_api_key: str | None = "fake-key") -> WorkerConfig:
    return WorkerConfig(
        queue_provider="local",
        local_queue_root="./.local-queue",
        api_base_url="http://api.local",
        internal_worker_secret="s3cret",
        storage_provider="local",
        local_storage_root="./storage/local",
        r2_account_id=None,
        r2_access_key_id=None,
        r2_secret_access_key=None,
        r2_bucket_name=None,
        r2_endpoint=None,
        azure_storage_connection_string=None,
        azure_storage_container_name=None,
        ocr_provider="fixture",
        paddleocr_lang="en",
        ocr_confidence_threshold=0.6,
        normalize_max_dimension_px=4000,
        normalize_jpeg_quality=85,
        ai_provider="claude",
        claude_api_key=claude_api_key,
        claude_model="claude-haiku-5-5",
        ai_prompt_schema_version="v1",
        clamav_host="localhost",
        clamav_port=3310,
        upload_max_pdf_pages=30,
    )


def _fake_tool_use_response(raw: dict) -> MagicMock:
    block = MagicMock()
    block.type = "tool_use"
    block.input = raw
    response = MagicMock()
    response.content = [block]
    return response


def test_raises_a_readable_error_when_api_key_missing():
    with pytest.raises(RuntimeError, match="CLAUDE_API_KEY"):
        ClaudeProvider(_config(claude_api_key=None))


def test_text_only_path_sends_no_document_or_image_block():
    fake_client = MagicMock()
    fake_client.messages.create.return_value = _fake_tool_use_response({"isAcademicallyRelevant": True, "events": []})

    with patch("anthropic.Anthropic") as mock_anthropic:
        mock_anthropic.return_value = fake_client
        provider = ClaudeProvider(_config())
        result = provider.classify_and_extract("v1", "OCR text here", {})

    assert result["isAcademicallyRelevant"] is True
    content = fake_client.messages.create.call_args.kwargs["messages"][0]["content"]
    assert all(block["type"] not in ("document", "image") for block in content)


def test_a_single_pdf_blob_becomes_one_native_document_block():
    # Regression protection for existing behavior: Claude reads a whole
    # multi-page PDF natively in one block -- must not change for a plain
    # (non-redacted) PDF vision-fallback call.
    fake_client = MagicMock()
    fake_client.messages.create.return_value = _fake_tool_use_response({"isAcademicallyRelevant": False, "events": []})

    with patch("anthropic.Anthropic") as mock_anthropic:
        mock_anthropic.return_value = fake_client
        provider = ClaudeProvider(_config())
        provider.classify_and_extract("v1", "", {}, document_bytes=b"fake-pdf-bytes", mime_type="application/pdf")

    content = fake_client.messages.create.call_args.kwargs["messages"][0]["content"]
    document_blocks = [block for block in content if block["type"] == "document"]
    assert len(document_blocks) == 1
    assert document_blocks[0]["source"]["media_type"] == "application/pdf"
    assert document_blocks[0]["source"]["data"] == base64.b64encode(b"fake-pdf-bytes").decode("ascii")


def test_a_single_image_blob_becomes_one_image_block():
    fake_client = MagicMock()
    fake_client.messages.create.return_value = _fake_tool_use_response({"isAcademicallyRelevant": False, "events": []})

    with patch("anthropic.Anthropic") as mock_anthropic:
        mock_anthropic.return_value = fake_client
        provider = ClaudeProvider(_config())
        provider.classify_and_extract("v1", "", {}, document_bytes=b"fake-jpeg-bytes", mime_type="image/jpeg")

    content = fake_client.messages.create.call_args.kwargs["messages"][0]["content"]
    image_blocks = [block for block in content if block["type"] == "image"]
    assert len(image_blocks) == 1
    assert image_blocks[0]["source"]["media_type"] == "image/jpeg"


def test_a_list_of_bytes_becomes_n_image_blocks_not_a_document_block():
    # New behavior this feature adds: the PII-redaction path (a no-text-layer
    # PDF, rasterized + redacted per page upstream) hands Claude a
    # list[bytes] of PNG pages instead of the original PDF bytes.
    fake_client = MagicMock()
    fake_client.messages.create.return_value = _fake_tool_use_response({"isAcademicallyRelevant": False, "events": []})

    with patch("anthropic.Anthropic") as mock_anthropic:
        mock_anthropic.return_value = fake_client
        provider = ClaudeProvider(_config())
        provider.classify_and_extract(
            "v1", "", {}, document_bytes=[b"redacted-page-1", b"redacted-page-2"], mime_type="application/pdf"
        )

    content = fake_client.messages.create.call_args.kwargs["messages"][0]["content"]
    document_blocks = [block for block in content if block["type"] == "document"]
    image_blocks = [block for block in content if block["type"] == "image"]
    assert document_blocks == []
    assert len(image_blocks) == 2
    assert all(block["source"]["media_type"] == "image/png" for block in image_blocks)
    assert image_blocks[0]["source"]["data"] == base64.b64encode(b"redacted-page-1").decode("ascii")
    assert image_blocks[1]["source"]["data"] == base64.b64encode(b"redacted-page-2").decode("ascii")


def test_prepends_a_known_children_preamble_when_context_has_children_with_a_grade():
    fake_client = MagicMock()
    fake_client.messages.create.return_value = _fake_tool_use_response({"isAcademicallyRelevant": False, "events": []})

    with patch("anthropic.Anthropic") as mock_anthropic:
        mock_anthropic.return_value = fake_client
        provider = ClaudeProvider(_config())
        provider.classify_and_extract("v1", "OCR text here", {"children": [{"firstName": "Viaan", "grade": "Grade 1"}]})

    content = fake_client.messages.create.call_args.kwargs["messages"][0]["content"]
    preamble_blocks = [block for block in content if block["type"] == "text" and "Known children" in block["text"]]
    assert len(preamble_blocks) == 1
    assert preamble_blocks[0]["text"] == "Known children on this account: Viaan (grade: Grade 1)"


@pytest.mark.parametrize("stop_reason", ["max_tokens", "refusal"])
def test_unfinished_response_fails_instead_of_reporting_no_events(stop_reason):
    fake_client = MagicMock()
    fake_client.messages.create.return_value = _fake_tool_use_response({})
    fake_client.messages.create.return_value.stop_reason = stop_reason

    with patch("anthropic.Anthropic") as mock_anthropic:
        mock_anthropic.return_value = fake_client
        with pytest.raises(RuntimeError, match=stop_reason):
            ClaudeProvider(_config()).classify_and_extract("v1", "text", {})


def test_falls_back_to_no_events_when_the_model_makes_no_tool_call():
    fake_client = MagicMock()
    response = MagicMock()
    response.content = []
    fake_client.messages.create.return_value = response

    with patch("anthropic.Anthropic") as mock_anthropic:
        mock_anthropic.return_value = fake_client
        provider = ClaudeProvider(_config())
        result = provider.classify_and_extract("v1", "text", {})

    assert result["isAcademicallyRelevant"] is False
    assert result["events"] == []
