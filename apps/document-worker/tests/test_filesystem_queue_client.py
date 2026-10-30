"""Part 17: the filesystem queue is what proves a genuine cross-process
round trip is possible at all — these tests use two independent
FileQueueClient instances pointed at the same directory (standing in for
"one instance in the Node process, one in the Python process") rather than
sharing a single client, since that's the actual scenario Part 17 needs to
prove.
"""

from __future__ import annotations

from src.config import WorkerConfig
from src.queue_client.factory import get_queue_client
from src.queue_client.filesystem_queue_client import FileQueueClient
from src.queue_client.http_polling_queue_client import HttpPollingQueueClient


def _config(tmp_path, queue_provider="local-fs") -> WorkerConfig:
    return WorkerConfig(
        queue_provider=queue_provider,
        local_queue_root=str(tmp_path),
        api_base_url="http://api.local",
        internal_worker_secret="s3cret",
        storage_provider="local",
        local_storage_root=str(tmp_path / "storage"),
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


def test_factory_returns_file_queue_client_for_local_fs(tmp_path):
    client = get_queue_client(_config(tmp_path))
    assert isinstance(client, FileQueueClient)


def test_factory_returns_http_polling_queue_client_for_postgres(tmp_path):
    client = get_queue_client(_config(tmp_path, queue_provider="postgres"))
    assert isinstance(client, HttpPollingQueueClient)


def test_publishes_a_message_a_second_independent_client_can_consume(tmp_path):
    publisher = FileQueueClient(_config(tmp_path))
    consumer = FileQueueClient(_config(tmp_path))

    received = []
    consumer.subscribe("document.scan.requested", lambda msg: received.append(msg))

    publisher.publish("document.scan.requested", {"documentId": "doc-1"})
    consumer._poll_once("document.scan.requested")

    assert received == [{"documentId": "doc-1"}]


def test_message_file_is_deleted_after_a_successful_handler(tmp_path):
    config = _config(tmp_path)
    publisher = FileQueueClient(config)
    consumer = FileQueueClient(config)
    consumer.subscribe("once.only", lambda msg: None)

    publisher.publish("once.only", {"x": 1})
    consumer._poll_once("once.only")

    remaining = [p for p in (tmp_path / "once.only").iterdir() if p.name.endswith(".json")]
    assert remaining == []


def test_message_is_moved_to_failed_when_handler_raises(tmp_path):
    config = _config(tmp_path)
    publisher = FileQueueClient(config)
    consumer = FileQueueClient(config)

    def _boom(_msg):
        raise RuntimeError("boom")

    consumer.subscribe("always.fails", _boom)
    publisher.publish("always.fails", {"x": 1})
    consumer._poll_once("always.fails")

    pending = [p for p in (tmp_path / "always.fails").iterdir() if p.name.endswith(".json")]
    assert pending == []
    failed = list((tmp_path / "always.fails" / ".failed").iterdir())
    assert len(failed) == 1
