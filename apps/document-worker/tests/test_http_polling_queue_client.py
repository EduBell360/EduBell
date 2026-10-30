"""Real urllib.request needs a live apps/api — everything below mocks
urllib.request.urlopen directly, keyed by (method, path), mirroring how
test_azure_blob_client.py (this client's predecessor) mocked its own SDK.
"""

from __future__ import annotations

import json
import threading
import time
from unittest.mock import MagicMock, patch

import pytest

from src.config import WorkerConfig
from src.queue_client.http_polling_queue_client import HttpPollingQueueClient


def _config(api_base_url: str | None = "http://api.local", internal_worker_secret: str | None = "s3cret") -> WorkerConfig:
    return WorkerConfig(
        queue_provider="postgres",
        local_queue_root="./.local-queue",
        api_base_url=api_base_url,
        internal_worker_secret=internal_worker_secret,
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


def _wait_for(check, timeout_seconds: float = 3.0, interval_seconds: float = 0.02) -> None:
    deadline = time.monotonic() + timeout_seconds
    while not check():
        if time.monotonic() > deadline:
            raise TimeoutError("_wait_for timed out")
        time.sleep(interval_seconds)


def _fake_response(status: int, body: dict | None = None):
    response = MagicMock()
    response.status = status
    response.read.return_value = json.dumps(body).encode("utf-8") if body is not None else b""
    response.__enter__.return_value = response
    response.__exit__.return_value = False
    return response


def test_raises_a_readable_error_when_not_configured():
    with pytest.raises(RuntimeError, match="API_BASE_URL/INTERNAL_WORKER_SECRET"):
        HttpPollingQueueClient(_config(api_base_url=None))


def test_publish_posts_the_payload_with_a_bearer_token():
    with patch("urllib.request.urlopen", return_value=_fake_response(204)) as mock_urlopen:
        client = HttpPollingQueueClient(_config())
        client.publish("document.scan.completed", {"documentId": "doc-1"})

    request = mock_urlopen.call_args.args[0]
    assert request.full_url == "http://api.local/api/v1/internal/queue/document.scan.completed/enqueue"
    assert request.get_method() == "POST"
    assert request.get_header("Authorization") == "Bearer s3cret"
    assert json.loads(request.data) == {"documentId": "doc-1"}


def test_poll_queue_invokes_the_handler_then_completes_the_message():
    responses = [
        _fake_response(200, {"id": "msg-1", "payload": {"documentId": "doc-1"}, "attemptCount": 1}),
        _fake_response(204),  # completes the message, then this poll finds nothing
    ]
    calls: list[tuple[str, str]] = []

    def fake_urlopen(request, timeout=None):
        calls.append((request.get_method(), request.full_url))
        return responses.pop(0) if request.get_method() == "GET" else _fake_response(204)

    received: list[dict] = []
    client = HttpPollingQueueClient(_config())
    client.subscribe("document.scan.requested", lambda payload: received.append(payload))

    with patch("urllib.request.urlopen", side_effect=fake_urlopen):
        thread = threading.Thread(target=client._poll_queue, args=("document.scan.requested",), daemon=True)
        thread.start()
        _wait_for(lambda: len(received) == 1)
        client.stop()
        thread.join(timeout=2)

    assert received == [{"documentId": "doc-1"}]
    assert ("POST", "http://api.local/api/v1/internal/queue/document.scan.requested/msg-1/complete") in calls


def test_poll_queue_fails_the_message_when_the_handler_raises():
    responses = [_fake_response(200, {"id": "msg-1", "payload": {}, "attemptCount": 1})]
    calls: list[tuple[str, str]] = []

    def fake_urlopen(request, timeout=None):
        calls.append((request.get_method(), request.full_url))
        return responses.pop(0) if request.get_method() == "GET" and responses else _fake_response(204)

    def handler(_payload):
        raise ValueError("boom")

    client = HttpPollingQueueClient(_config())
    client.subscribe("document.scan.requested", handler)

    with patch("urllib.request.urlopen", side_effect=fake_urlopen):
        thread = threading.Thread(target=client._poll_queue, args=("document.scan.requested",), daemon=True)
        thread.start()
        _wait_for(lambda: ("POST", "http://api.local/api/v1/internal/queue/document.scan.requested/msg-1/fail") in calls)
        client.stop()
        thread.join(timeout=2)

    assert ("POST", "http://api.local/api/v1/internal/queue/document.scan.requested/msg-1/fail") in calls
