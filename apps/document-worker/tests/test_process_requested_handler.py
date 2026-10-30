"""Part 19/20: process_requested_handler downloads the processing copy, runs
OCR -> AI extraction, and republishes DOCUMENT_PROCESS_COMPLETED with
whatever candidate events survived — or a FAILED completion if the pipeline
itself throws, never leaving the document silently stuck.
"""

from __future__ import annotations

from src.config import WorkerConfig
from src.handlers import process_requested_handler
from src.providers.ocr.fixture_ocr_provider import FixtureOCRProvider
from src.providers.pii.null_provider import NullPIIProvider
from src.queue_client.base import DOCUMENT_PROCESS_COMPLETED


class _RecordingQueueClient:
    def __init__(self) -> None:
        self.published: list[tuple[str, dict]] = []

    def subscribe(self, queue_name, handler):  # pragma: no cover - unused here
        raise NotImplementedError

    def publish(self, queue_name, payload) -> None:
        self.published.append((queue_name, payload))

    def run_forever(self) -> None:  # pragma: no cover - unused here
        raise NotImplementedError


class _FakeStorageClient:
    def __init__(self, seed: dict[str, bytes]) -> None:
        self.objects = dict(seed)

    def download(self, key: str) -> bytes:
        return self.objects[key]

    def upload(self, key, data, content_type) -> None:  # pragma: no cover - unused here
        self.objects[key] = data

    def move(self, source_key, dest_key) -> None:  # pragma: no cover - unused here
        raise NotImplementedError


class _StubAIProvider:
    def __init__(self, result: dict) -> None:
        self._result = result

    def classify_and_extract(self, prompt_version, ocr_text, context, document_bytes=None, mime_type=None):
        return self._result


def _config() -> WorkerConfig:
    return WorkerConfig(
        queue_provider="local-fs",
        local_queue_root="/tmp/unused",
        api_base_url="http://api.local",
        internal_worker_secret="s3cret",
        storage_provider="local",
        local_storage_root="/tmp/unused-storage",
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


def test_republishes_completed_with_candidate_events():
    storage = _FakeStorageClient({"processing/acc-1/doc-1.jpg": b"fake image bytes"})
    ocr_provider = FixtureOCRProvider(fixture_text="Exam on Friday", confidence=0.95)
    ai_result = {
        "isAcademicallyRelevant": True,
        "events": [{"title": "Maths Exam", "eventType": "EXAM", "confidence": 0.9}],
        "model": "test-model",
        "promptVersion": "v1",
    }
    ai_provider = _StubAIProvider(ai_result)
    queue_client = _RecordingQueueClient()

    process_requested_handler.handle(
        {"documentId": "doc-1", "accountId": "acc-1", "storageKeyProcessing": "processing/acc-1/doc-1.jpg", "mimeType": "image/jpeg"},
        queue_client,
        storage,
        ocr_provider,
        ai_provider,
        NullPIIProvider(),
        _config(),
    )

    assert len(queue_client.published) == 1
    queue_name, payload = queue_client.published[0]
    assert queue_name == DOCUMENT_PROCESS_COMPLETED
    assert payload["status"] == "COMPLETED"
    assert payload["isAcademicallyRelevant"] is True
    assert payload["events"] == ai_result["events"]
    assert payload["aiModel"] == "test-model"
    assert payload["ocrConfidence"] == 0.95


def test_rawtext_message_skips_storage_download_and_extracts_from_text():
    # Empty seed -- download() would raise KeyError if it were ever called,
    # proving the rawText branch never touches storage at all.
    storage = _FakeStorageClient({})
    ai_result = {
        "isAcademicallyRelevant": True,
        "events": [{"title": "Sports Day", "eventType": "SPORTS", "confidence": 0.9}],
        "model": "test-model",
        "promptVersion": "v1",
    }
    ai_provider = _StubAIProvider(ai_result)
    queue_client = _RecordingQueueClient()

    process_requested_handler.handle(
        {"documentId": "doc-1", "accountId": "acc-1", "rawText": "Sports Day is on 12th March.", "children": []},
        queue_client,
        storage,
        FixtureOCRProvider(),
        ai_provider,
        NullPIIProvider(),
        _config(),
    )

    assert len(queue_client.published) == 1
    queue_name, payload = queue_client.published[0]
    assert queue_name == DOCUMENT_PROCESS_COMPLETED
    assert payload["status"] == "COMPLETED"
    assert payload["ocrConfidence"] == 1.0
    assert payload["events"] == ai_result["events"]


def test_pipeline_failure_republishes_failed_not_silence():
    storage = _FakeStorageClient({})  # empty -> download() raises KeyError
    ocr_provider = FixtureOCRProvider()
    ai_provider = _StubAIProvider({"isAcademicallyRelevant": False, "events": []})
    queue_client = _RecordingQueueClient()

    process_requested_handler.handle(
        {"documentId": "doc-1", "accountId": "acc-1", "storageKeyProcessing": "missing-key", "mimeType": "image/jpeg"},
        queue_client,
        storage,
        ocr_provider,
        ai_provider,
        NullPIIProvider(),
        _config(),
    )

    queue_name, payload = queue_client.published[0]
    assert payload["status"] == "FAILED"
    assert payload["documentId"] == "doc-1"
