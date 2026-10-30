"""Real azure-openai/pymupdf need a live Foundry deployment / real PDF bytes
respectively — everything below mocks openai.AzureOpenAI and pymupdf
directly (the provider imports both lazily from inside its own methods, so
patching the modules' attributes, not the provider module's, is what
actually takes effect).
"""

from __future__ import annotations

import base64
from unittest.mock import MagicMock, patch

import pytest

from src.config import WorkerConfig
from src.providers.ai.azure_foundry_provider import (
    AzureFoundryProvider,
    _tool_to_function,
)
from src.providers.ai.schema import EXTRACTION_TOOL_SCHEMA


def _config(
    text_deployment: str | None = "fake-text-deployment",
    vision_deployment: str | None = "fake-vision-deployment",
) -> WorkerConfig:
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
        ai_provider="azure-foundry",
        claude_api_key=None,
        claude_model="claude-sonnet-4-5",
        ai_prompt_schema_version="v1",
        azure_foundry_endpoint="https://fake-resource.openai.azure.com/",
        azure_foundry_api_key="fake-key",
        azure_foundry_api_version="2024-10-21",
        azure_foundry_deployment_text=text_deployment,
        azure_foundry_deployment_vision=vision_deployment,
        clamav_host="localhost",
        clamav_port=3310,
        upload_max_pdf_pages=30,
        pii_redaction_provider="none",
        azure_language_endpoint=None,
    )


def test_tool_to_function_converts_the_anthropic_style_schema():
    converted = _tool_to_function(EXTRACTION_TOOL_SCHEMA)
    assert converted == {
        "type": "function",
        "function": {
            "name": "record_candidate_events",
            "description": EXTRACTION_TOOL_SCHEMA["description"],
            "parameters": EXTRACTION_TOOL_SCHEMA["input_schema"],
        },
    }


def test_raises_a_readable_error_listing_every_missing_env_var():
    with pytest.raises(RuntimeError, match="AZURE_FOUNDRY_DEPLOYMENT_TEXT, AZURE_FOUNDRY_DEPLOYMENT_VISION"):
        AzureFoundryProvider(_config(text_deployment=None, vision_deployment=None))


def _fake_tool_call_response(raw: dict) -> MagicMock:
    import json

    response = MagicMock()
    tool_call = MagicMock()
    tool_call.function.arguments = json.dumps(raw)
    response.choices = [MagicMock(message=MagicMock(tool_calls=[tool_call]))]
    return response


def test_text_only_path_uses_the_text_deployment_and_sends_no_image_content():
    fake_client = MagicMock()
    fake_client.chat.completions.create.return_value = _fake_tool_call_response(
        {"isAcademicallyRelevant": True, "events": [{"title": "Exam", "eventType": "EXAM", "confidence": 0.9}]}
    )

    with patch("openai.AzureOpenAI") as mock_azure_openai:
        mock_azure_openai.return_value = fake_client
        provider = AzureFoundryProvider(_config())
        result = provider.classify_and_extract("v1", "OCR text here", {})

    assert result["model"] == "fake-text-deployment"
    assert result["isAcademicallyRelevant"] is True
    call = fake_client.chat.completions.create.call_args
    assert call.kwargs["model"] == "fake-text-deployment"
    user_content = call.kwargs["messages"][1]["content"]
    assert all(block["type"] != "image_url" for block in user_content)


def test_vision_path_with_a_plain_image_uses_the_vision_deployment():
    fake_client = MagicMock()
    fake_client.chat.completions.create.return_value = _fake_tool_call_response({"isAcademicallyRelevant": False, "events": []})

    with patch("openai.AzureOpenAI") as mock_azure_openai:
        mock_azure_openai.return_value = fake_client
        provider = AzureFoundryProvider(_config())
        result = provider.classify_and_extract("v1", "", {}, document_bytes=b"fake-jpeg-bytes", mime_type="image/jpeg")

    assert result["model"] == "fake-vision-deployment"
    call = fake_client.chat.completions.create.call_args
    assert call.kwargs["model"] == "fake-vision-deployment"
    user_content = call.kwargs["messages"][1]["content"]
    image_blocks = [block for block in user_content if block["type"] == "image_url"]
    assert len(image_blocks) == 1
    assert image_blocks[0]["image_url"]["url"].startswith("data:image/jpeg;base64,")


def test_vision_path_with_a_pdf_rasterizes_each_page_up_to_the_cap():
    fake_client = MagicMock()
    fake_client.chat.completions.create.return_value = _fake_tool_call_response({"isAcademicallyRelevant": False, "events": []})

    fake_pages = [MagicMock() for _ in range(7)]  # more than PDF_VISION_MAX_PAGES (5)
    for i, page in enumerate(fake_pages):
        page.get_pixmap.return_value.tobytes.return_value = f"page-{i}".encode()
    fake_doc = MagicMock()
    fake_doc.__enter__.return_value = fake_pages
    fake_doc.__exit__.return_value = False
    fake_doc.__iter__.return_value = iter(fake_pages)

    with (
        patch("openai.AzureOpenAI") as mock_azure_openai,
        patch("pymupdf.open") as mock_pymupdf_open,
    ):
        mock_azure_openai.return_value = fake_client
        mock_pymupdf_open.return_value = fake_doc
        provider = AzureFoundryProvider(_config())
        provider.classify_and_extract("v1", "", {}, document_bytes=b"fake-pdf-bytes", mime_type="application/pdf")

    call = fake_client.chat.completions.create.call_args
    user_content = call.kwargs["messages"][1]["content"]
    image_blocks = [block for block in user_content if block["type"] == "image_url"]
    # Capped at PDF_VISION_MAX_PAGES (5), not all 7 pages.
    assert len(image_blocks) == 5
    assert all(block["image_url"]["url"].startswith("data:image/png;base64,") for block in image_blocks)


def test_falls_back_to_no_events_when_the_model_makes_no_tool_call():
    fake_client = MagicMock()
    response = MagicMock()
    response.choices = [MagicMock(message=MagicMock(tool_calls=None))]
    fake_client.chat.completions.create.return_value = response

    with patch("openai.AzureOpenAI") as mock_azure_openai:
        mock_azure_openai.return_value = fake_client
        provider = AzureFoundryProvider(_config())
        result = provider.classify_and_extract("v1", "text", {})

    assert result == {"isAcademicallyRelevant": False, "events": [], "model": "fake-text-deployment", "promptVersion": "v1"}


def test_prepends_a_known_children_preamble_when_context_has_children_with_a_grade():
    fake_client = MagicMock()
    fake_client.chat.completions.create.return_value = _fake_tool_call_response({"isAcademicallyRelevant": False, "events": []})

    with patch("openai.AzureOpenAI") as mock_azure_openai:
        mock_azure_openai.return_value = fake_client
        provider = AzureFoundryProvider(_config())
        provider.classify_and_extract("v1", "OCR text here", {"children": [{"firstName": "Viaan", "grade": "Grade 1"}]})

    user_content = fake_client.chat.completions.create.call_args.kwargs["messages"][1]["content"]
    preamble_blocks = [block for block in user_content if block["type"] == "text" and "Known children" in block["text"]]
    assert len(preamble_blocks) == 1
    assert preamble_blocks[0]["text"] == "Known children on this account: Viaan (grade: Grade 1)"


def test_omits_the_known_children_preamble_when_context_has_no_children():
    fake_client = MagicMock()
    fake_client.chat.completions.create.return_value = _fake_tool_call_response({"isAcademicallyRelevant": False, "events": []})

    with patch("openai.AzureOpenAI") as mock_azure_openai:
        mock_azure_openai.return_value = fake_client
        provider = AzureFoundryProvider(_config())
        provider.classify_and_extract("v1", "OCR text here", {})

    user_content = fake_client.chat.completions.create.call_args.kwargs["messages"][1]["content"]
    assert all("Known children" not in block.get("text", "") for block in user_content)


def test_uses_max_completion_tokens_not_max_tokens():
    # Real production bug: gpt-5-mini (the vision-fallback deployment)
    # rejects the legacy `max_tokens` param outright ("Unsupported
    # parameter... Use 'max_completion_tokens' instead") -- confirmed via a
    # live 400 from Azure OpenAI. `max_completion_tokens` is the current
    # param across the Chat Completions API and works for both deployments.
    fake_client = MagicMock()
    fake_client.chat.completions.create.return_value = _fake_tool_call_response({"isAcademicallyRelevant": False, "events": []})

    with patch("openai.AzureOpenAI") as mock_azure_openai:
        mock_azure_openai.return_value = fake_client
        provider = AzureFoundryProvider(_config())
        provider.classify_and_extract("v1", "text", {})

    call = fake_client.chat.completions.create.call_args
    assert "max_tokens" not in call.kwargs
    assert call.kwargs["max_completion_tokens"] == 4096


def test_list_of_bytes_document_bytes_skips_rasterization_and_sends_each_as_an_image():
    # PII-redaction path (pipeline/extract.py): a no-text-layer PDF's pages
    # are rasterized + redacted upstream before classify_and_extract is ever
    # called, so document_bytes arrives as an already-rasterized list --
    # must NOT be re-rasterized (that would silently discard the redaction).
    fake_client = MagicMock()
    fake_client.chat.completions.create.return_value = _fake_tool_call_response({"isAcademicallyRelevant": False, "events": []})

    with (
        patch("openai.AzureOpenAI") as mock_azure_openai,
        patch("pymupdf.open") as mock_pymupdf_open,
    ):
        mock_azure_openai.return_value = fake_client
        provider = AzureFoundryProvider(_config())
        provider.classify_and_extract(
            "v1", "", {}, document_bytes=[b"redacted-page-1", b"redacted-page-2"], mime_type="application/pdf"
        )

    mock_pymupdf_open.assert_not_called()
    call = fake_client.chat.completions.create.call_args
    user_content = call.kwargs["messages"][1]["content"]
    image_blocks = [block for block in user_content if block["type"] == "image_url"]
    assert len(image_blocks) == 2
    assert image_blocks[0]["image_url"]["url"] == f"data:image/png;base64,{base64.b64encode(b'redacted-page-1').decode('ascii')}"
    assert image_blocks[1]["image_url"]["url"] == f"data:image/png;base64,{base64.b64encode(b'redacted-page-2').decode('ascii')}"


def test_retries_a_connectivity_blip_via_the_shared_retry_helper():
    fake_client = MagicMock()

    with patch("openai.AzureOpenAI") as mock_azure_openai, patch("openai.APIConnectionError", Exception):
        mock_azure_openai.return_value = fake_client
        # First call raises the (patched-to-plain-Exception) connection
        # error, second call succeeds -- proves classify_and_extract really
        # is routed through retry_with_backoff, not just importing it.
        fake_client.chat.completions.create.side_effect = [Exception("connection blip"), _fake_tool_call_response({"isAcademicallyRelevant": False, "events": []})]

        provider = AzureFoundryProvider(_config())
        with patch("src.providers.ai.retry.time.sleep"):
            result = provider.classify_and_extract("v1", "text", {})

    assert result["isAcademicallyRelevant"] is False
    assert fake_client.chat.completions.create.call_count == 2
