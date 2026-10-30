"""Real boto3 needs a live R2 bucket — everything below mocks boto3.client
directly (the client under test imports boto3 lazily from inside its own
method, so patching the boto3 module's attribute, not the client module's,
is what actually takes effect). Mirrors tests/test_azure_blob_client.py's
approach for its own SDK.
"""

from __future__ import annotations

from unittest.mock import MagicMock, patch

import pytest

from src.config import WorkerConfig
from src.storage_client.r2_client import R2StorageClient


def _config(
    r2_account_id: str | None = "acct",
    r2_access_key_id: str | None = "key",
    r2_secret_access_key: str | None = "secret",
    r2_bucket_name: str | None = "fakebucket",
    r2_endpoint: str | None = "https://acct.r2.cloudflarestorage.com",
) -> WorkerConfig:
    return WorkerConfig(
        queue_provider="local",
        local_queue_root="./.local-queue",
        api_base_url="http://api.local",
        internal_worker_secret="s3cret",
        storage_provider="r2",
        local_storage_root="./storage/local",
        r2_account_id=r2_account_id,
        r2_access_key_id=r2_access_key_id,
        r2_secret_access_key=r2_secret_access_key,
        r2_bucket_name=r2_bucket_name,
        r2_endpoint=r2_endpoint,
        azure_storage_connection_string=None,
        azure_storage_container_name=None,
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
    with pytest.raises(RuntimeError, match="R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME, R2_ENDPOINT"):
        R2StorageClient(_config(r2_account_id=None, r2_access_key_id=None, r2_secret_access_key=None, r2_bucket_name=None, r2_endpoint=None))


def test_download_returns_the_full_downloaded_bytes():
    fake_body = MagicMock()
    fake_body.read.return_value = b"file contents"
    fake_s3 = MagicMock()
    fake_s3.get_object.return_value = {"Body": fake_body}

    with patch("boto3.client", return_value=fake_s3) as mock_boto3_client:
        client = R2StorageClient(_config())
        result = client.download("canonical/doc-1.pdf")

    assert result == b"file contents"
    fake_s3.get_object.assert_called_once_with(Bucket="fakebucket", Key="canonical/doc-1.pdf")
    mock_boto3_client.assert_called_once_with(
        "s3", endpoint_url="https://acct.r2.cloudflarestorage.com", aws_access_key_id="key", aws_secret_access_key="secret", region_name="auto"
    )


def test_upload_sends_the_body_and_content_type():
    fake_s3 = MagicMock()

    with patch("boto3.client", return_value=fake_s3):
        client = R2StorageClient(_config())
        client.upload("quarantine/doc-1.pdf", b"pdf bytes", "application/pdf")

    fake_s3.put_object.assert_called_once_with(Bucket="fakebucket", Key="quarantine/doc-1.pdf", Body=b"pdf bytes", ContentType="application/pdf")


def test_move_copies_then_deletes_the_source():
    fake_s3 = MagicMock()

    with patch("boto3.client", return_value=fake_s3):
        client = R2StorageClient(_config())
        client.move("quarantine/doc-1.pdf", "canonical/doc-1.pdf")

    fake_s3.copy_object.assert_called_once_with(
        Bucket="fakebucket", CopySource={"Bucket": "fakebucket", "Key": "quarantine/doc-1.pdf"}, Key="canonical/doc-1.pdf"
    )
    fake_s3.delete_object.assert_called_once_with(Bucket="fakebucket", Key="quarantine/doc-1.pdf")
