"""PII-redaction provider tests.

NullPIIProvider is a pure passthrough (no dependency needed). AzureLanguagePIIProvider
mocks azure.ai.textanalytics.TextAnalyticsClient directly (the provider imports it
lazily from inside its own method, so patching the module's own attribute is what
actually takes effect, mirroring this worker's established style for
openai.AzureOpenAI/anthropic.Anthropic). Fake SDK results use SimpleNamespace
rather than MagicMock so an unset attribute (e.g. is_error) reads as a real
missing value instead of MagicMock's auto-vivified (and truthy) attribute stub.
"""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest

from src.config import WorkerConfig
from src.providers.pii.azure_language_provider import AzureLanguagePIIProvider
from src.providers.pii.null_provider import NullPIIProvider


def _config(azure_language_endpoint: str | None = "https://fake-resource.cognitiveservices.azure.com", azure_foundry_api_key: str | None = "fake-key") -> WorkerConfig:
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
        ai_provider="null",
        claude_api_key=None,
        claude_model="claude-sonnet-4-5",
        ai_prompt_schema_version="v1",
        azure_foundry_endpoint=None,
        azure_foundry_api_key=azure_foundry_api_key,
        azure_foundry_api_version="2024-10-21",
        azure_foundry_deployment_text=None,
        azure_foundry_deployment_vision=None,
        clamav_host="localhost",
        clamav_port=3310,
        upload_max_pdf_pages=30,
        pii_redaction_provider="azure-language",
        azure_language_endpoint=azure_language_endpoint,
    )


def _fake_entity(category: str, text: str, offset: int, length: int) -> SimpleNamespace:
    return SimpleNamespace(category=category, text=text, offset=offset, length=length)


def _fake_doc_result(entities: list[SimpleNamespace], is_error: bool = False) -> SimpleNamespace:
    return SimpleNamespace(is_error=is_error, entities=entities)


class TestNullPIIProvider:
    def test_returns_every_line_unchanged_with_no_entities(self):
        provider = NullPIIProvider()
        result = provider.redact_lines(["My name is Viaan", "Roll no GJ0207-01-F-113"])
        assert result == [
            {"redacted_text": "My name is Viaan", "entities": []},
            {"redacted_text": "Roll no GJ0207-01-F-113", "entities": []},
        ]

    def test_empty_input_returns_empty_list(self):
        assert NullPIIProvider().redact_lines([]) == []


class TestAzureLanguagePIIProvider:
    def test_raises_a_readable_error_listing_every_missing_env_var(self):
        with pytest.raises(RuntimeError, match="AZURE_LANGUAGE_ENDPOINT, AZURE_FOUNDRY_API_KEY"):
            AzureLanguagePIIProvider(_config(azure_language_endpoint=None, azure_foundry_api_key=None))

    def test_empty_input_returns_empty_list_without_calling_the_client(self):
        with patch("azure.ai.textanalytics.TextAnalyticsClient") as mock_client_cls:
            provider = AzureLanguagePIIProvider(_config())
            result = provider.redact_lines([])
        assert result == []
        mock_client_cls.assert_not_called()

    def test_redacts_a_line_with_a_person_entity(self):
        fake_client = MagicMock()
        fake_client.recognize_pii_entities.return_value = [
            _fake_doc_result([_fake_entity("Person", "Viaan", 11, 5)]),
        ]

        with patch("azure.ai.textanalytics.TextAnalyticsClient") as mock_client_cls:
            mock_client_cls.return_value = fake_client
            provider = AzureLanguagePIIProvider(_config())
            result = provider.redact_lines(["My name is Viaan"])

        assert result == [
            {
                "redacted_text": "My name is *****",
                "entities": [{"category": "Person", "text": "Viaan", "offset": 11, "length": 5}],
            },
        ]

    def test_roll_number_shaped_token_is_caught_by_the_regex_safety_net(self):
        # Confirmed live against the real Azure AI Language API: a genuine
        # admit-card roll number ("GJ0207-01-F-113") is NOT tagged by the
        # NER model at all -- this is the gap the regex closes.
        fake_client = MagicMock()
        fake_client.recognize_pii_entities.return_value = [_fake_doc_result([])]

        with patch("azure.ai.textanalytics.TextAnalyticsClient") as mock_client_cls:
            mock_client_cls.return_value = fake_client
            provider = AzureLanguagePIIProvider(_config())
            result = provider.redact_lines(["Roll No.: GJ0207-01-F-113"])

        assert result[0]["entities"] == [{"category": "IDNumber", "text": "GJ0207-01-F-113", "offset": 10, "length": 15}]
        assert "GJ0207-01-F-113" not in result[0]["redacted_text"]
        assert result[0]["redacted_text"] == "Roll No.: " + "*" * len("GJ0207-01-F-113")

    def test_does_not_double_redact_a_roll_number_azure_already_tagged(self):
        fake_client = MagicMock()
        fake_client.recognize_pii_entities.return_value = [
            _fake_doc_result([_fake_entity("IDNumber", "GJ0207-01-F-113", 10, 15)]),
        ]

        with patch("azure.ai.textanalytics.TextAnalyticsClient") as mock_client_cls:
            mock_client_cls.return_value = fake_client
            provider = AzureLanguagePIIProvider(_config())
            result = provider.redact_lines(["Roll No.: GJ0207-01-F-113"])

        assert len(result[0]["entities"]) == 1

    def test_a_line_with_no_entities_is_returned_unchanged(self):
        fake_client = MagicMock()
        fake_client.recognize_pii_entities.return_value = [_fake_doc_result([])]

        with patch("azure.ai.textanalytics.TextAnalyticsClient") as mock_client_cls:
            mock_client_cls.return_value = fake_client
            provider = AzureLanguagePIIProvider(_config())
            result = provider.redact_lines(["Exam on Friday at 9am"])

        assert result == [{"redacted_text": "Exam on Friday at 9am", "entities": []}]

    def test_an_errored_line_is_left_unredacted_rather_than_raising(self):
        fake_client = MagicMock()
        fake_client.recognize_pii_entities.return_value = [_fake_doc_result([], is_error=True)]

        with patch("azure.ai.textanalytics.TextAnalyticsClient") as mock_client_cls:
            mock_client_cls.return_value = fake_client
            provider = AzureLanguagePIIProvider(_config())
            result = provider.redact_lines(["some line"])

        assert result == [{"redacted_text": "some line", "entities": []}]

    def test_batches_lines_larger_than_batch_size_across_multiple_calls(self):
        from src.providers.pii.azure_language_provider import BATCH_SIZE

        fake_client = MagicMock()
        fake_client.recognize_pii_entities.side_effect = lambda documents: [_fake_doc_result([]) for _ in documents]
        lines = [f"line {i}" for i in range(BATCH_SIZE + 3)]

        with patch("azure.ai.textanalytics.TextAnalyticsClient") as mock_client_cls:
            mock_client_cls.return_value = fake_client
            provider = AzureLanguagePIIProvider(_config())
            result = provider.redact_lines(lines)

        assert len(result) == len(lines)
        assert fake_client.recognize_pii_entities.call_count == 2
