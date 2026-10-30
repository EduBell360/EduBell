"""Real azure-storage-blob needs a live storage account — everything below
mocks azure.storage.blob's BlobServiceClient/ContentSettings directly (the
client under test imports them lazily from inside its own methods, so
patching the azure.storage.blob module's attributes, not the client
module's, is what actually takes effect).
"""

from __future__ import annotations

from unittest.mock import MagicMock, patch

import pytest

from src.config import WorkerConfig
from src.storage_client.azure_blob_client import AzureBlobStorageClient


def _config(conn_str: str | None = "DefaultEndpointsProtocol=https;AccountName=fake;AccountKey=fake") -> WorkerConfig:
    return WorkerConfig(
        queue_provider="local",
        local_queue_root="./.local-queue",
        api_base_url="http://api.local",
        internal_worker_secret="s3cret",
        storage_provider="azure-blob",
        local_storage_root="./storage/local",
        r2_account_id=None,
        r2_access_key_id=None,
        r2_secret_access_key=None,
        r2_bucket_name=None,
        r2_endpoint=None,
        azure_storage_connection_string=conn_str,
        azure_storage_container_name="fakecontainer" if conn_str else None,
        ocr_provider="fixture",
        paddleocr_lang="en",
        ocr_confidence_threshold=0.6,
        normalize_max_dimension_px=4000,
        normalize_jpeg_quality=85,
        ai_provider="fixture",
        claude_api_key=None,
        claude_model="claude-sonnet-4-5",
        ai_prompt_schema_version="v1",
        azure_foundry_endpoint=None,
        azure_foundry_api_key=None,
        azure_foundry_api_version="2024-10-21",
        azure_foundry_deployment_text=None,
        azure_foundry_deployment_vision=None,
        clamav_host="localhost",
        clamav_port=3310,
        upload_max_pdf_pages=30,
        pii_redaction_provider="none",
        azure_language_endpoint=None,
    )


def test_raises_a_readable_error_listing_every_missing_env_var():
    with pytest.raises(RuntimeError, match="AZURE_STORAGE_CONNECTION_STRING, AZURE_STORAGE_CONTAINER_NAME"):
        AzureBlobStorageClient(_config(conn_str=None))


def _fake_blob_client(key: str, url_suffix: str | None = None):
    blob_client = MagicMock()
    blob_client.url = f"https://fakeaccount.blob.core.windows.net/fakecontainer/{url_suffix or key}"
    return blob_client


def test_download_returns_the_full_downloaded_bytes():
    fake_downloader = MagicMock()
    fake_downloader.readall.return_value = b"file contents"
    fake_blob_client = _fake_blob_client("canonical/doc-1.pdf")
    fake_blob_client.download_blob.return_value = fake_downloader
    fake_container = MagicMock()
    fake_container.get_blob_client.return_value = fake_blob_client

    with patch("azure.storage.blob.BlobServiceClient") as mock_service_client_cls:
        mock_service_client_cls.from_connection_string.return_value.get_container_client.return_value = fake_container
        client = AzureBlobStorageClient(_config())
        result = client.download("canonical/doc-1.pdf")

    assert result == b"file contents"
    fake_container.get_blob_client.assert_called_once_with("canonical/doc-1.pdf")


def test_upload_sets_overwrite_and_content_type():
    fake_blob_client = _fake_blob_client("quarantine/doc-1.pdf")
    fake_container = MagicMock()
    fake_container.get_blob_client.return_value = fake_blob_client

    with patch("azure.storage.blob.BlobServiceClient") as mock_service_client_cls:
        mock_service_client_cls.from_connection_string.return_value.get_container_client.return_value = fake_container
        client = AzureBlobStorageClient(_config())
        client.upload("quarantine/doc-1.pdf", b"pdf bytes", "application/pdf")

    fake_blob_client.upload_blob.assert_called_once()
    call = fake_blob_client.upload_blob.call_args
    assert call.args[0] == b"pdf bytes"
    assert call.kwargs["overwrite"] is True
    assert call.kwargs["content_settings"].content_type == "application/pdf"


def test_move_polls_until_copy_succeeds_then_deletes_the_source():
    source_client = _fake_blob_client("quarantine/doc-1.pdf")
    dest_client = _fake_blob_client("canonical/doc-1.pdf")

    # First poll: pending. Second poll: success.
    pending_props = MagicMock()
    pending_props.copy.status = "pending"
    success_props = MagicMock()
    success_props.copy.status = "success"
    dest_client.get_blob_properties.side_effect = [pending_props, success_props]

    fake_container = MagicMock()
    fake_container.get_blob_client.side_effect = lambda key: source_client if key == "quarantine/doc-1.pdf" else dest_client

    with (
        patch("azure.storage.blob.BlobServiceClient") as mock_service_client_cls,
        patch("src.storage_client.azure_blob_client.time.sleep") as mock_sleep,
    ):
        mock_service_client_cls.from_connection_string.return_value.get_container_client.return_value = fake_container
        client = AzureBlobStorageClient(_config())
        client.move("quarantine/doc-1.pdf", "canonical/doc-1.pdf")

    dest_client.start_copy_from_url.assert_called_once_with(source_client.url)
    assert dest_client.get_blob_properties.call_count == 2
    mock_sleep.assert_called_once()
    source_client.delete_blob.assert_called_once()


def test_move_raises_if_the_copy_fails():
    source_client = _fake_blob_client("quarantine/doc-1.pdf")
    dest_client = _fake_blob_client("canonical/doc-1.pdf")
    failed_props = MagicMock()
    failed_props.copy.status = "failed"
    dest_client.get_blob_properties.return_value = failed_props

    fake_container = MagicMock()
    fake_container.get_blob_client.side_effect = lambda key: source_client if key == "quarantine/doc-1.pdf" else dest_client

    with patch("azure.storage.blob.BlobServiceClient") as mock_service_client_cls:
        mock_service_client_cls.from_connection_string.return_value.get_container_client.return_value = fake_container
        client = AzureBlobStorageClient(_config())
        with pytest.raises(RuntimeError, match="failed"):
            client.move("quarantine/doc-1.pdf", "canonical/doc-1.pdf")

    source_client.delete_blob.assert_not_called()
