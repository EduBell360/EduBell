"""Part 17 proved the round trip with a no-op scan; Part 18 makes the scan
itself real. malware_scan.scan() is monkeypatched here (its real behavior
against a live ClamAV is covered separately by test_malware_scan.py) so this
test verifies the handler's own orchestration: clean -> normalize -> upload
-> CLEAN completion; infected -> INFECTED completion, no upload; an
unexpected exception -> FAILED completion, never silently swallowed.
"""

from __future__ import annotations

from src.config import WorkerConfig
from src.handlers import scan_requested_handler
from src.queue_client.base import DOCUMENT_SCAN_COMPLETED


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
    def __init__(self, seed: dict[str, bytes] | None = None) -> None:
        self.objects: dict[str, bytes] = dict(seed or {})

    def download(self, key: str) -> bytes:
        return self.objects[key]

    def upload(self, key: str, data: bytes, content_type: str) -> None:
        self.objects[key] = data

    def move(self, source_key: str, dest_key: str) -> None:
        self.objects[dest_key] = self.objects.pop(source_key)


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


def test_infected_file_republishes_infected_and_never_uploads_a_processing_copy(monkeypatch):
    monkeypatch.setattr(
        scan_requested_handler.malware_scan,
        "scan",
        lambda data, host, port: {"clean": False, "signature": "Eicar-Test-Signature"},
    )
    queue_client = _RecordingQueueClient()
    storage = _FakeStorageClient(seed={"quarantine/acc-1/doc-1.pdf": b"whatever"})

    scan_requested_handler.handle(
        {"documentId": "doc-1", "accountId": "acc-1", "storageKeyQuarantine": "quarantine/acc-1/doc-1.pdf", "mimeType": "application/pdf"},
        queue_client,
        storage,
        _config(),
    )

    assert len(queue_client.published) == 1
    queue_name, payload = queue_client.published[0]
    assert queue_name == DOCUMENT_SCAN_COMPLETED
    assert payload["scanResult"] == "INFECTED"
    assert "Eicar-Test-Signature" in payload["reason"]
    assert list(storage.objects.keys()) == ["quarantine/acc-1/doc-1.pdf"]  # nothing else was written


def test_clean_pdf_passes_through_unchanged_and_republishes_clean(monkeypatch):
    monkeypatch.setattr(scan_requested_handler.malware_scan, "scan", lambda data, host, port: {"clean": True, "signature": None})
    pdf_bytes = _tiny_real_pdf(page_count=2)
    queue_client = _RecordingQueueClient()
    storage = _FakeStorageClient(seed={"quarantine/acc-1/doc-1.pdf": pdf_bytes})

    scan_requested_handler.handle(
        {"documentId": "doc-1", "accountId": "acc-1", "storageKeyQuarantine": "quarantine/acc-1/doc-1.pdf", "mimeType": "application/pdf"},
        queue_client,
        storage,
        _config(),
    )

    queue_name, payload = queue_client.published[0]
    assert payload["scanResult"] == "CLEAN"
    assert payload["pageCount"] == 2
    processing_key = payload["storageKeyProcessing"]
    assert processing_key == "processing/acc-1/doc-1.pdf"
    assert storage.objects[processing_key] == pdf_bytes  # unchanged, not recompressed


def test_clean_image_is_normalized_before_upload(monkeypatch):
    monkeypatch.setattr(scan_requested_handler.malware_scan, "scan", lambda data, host, port: {"clean": True, "signature": None})
    jpeg_bytes = _tiny_real_jpeg()
    queue_client = _RecordingQueueClient()
    storage = _FakeStorageClient(seed={"quarantine/acc-1/doc-1.jpg": jpeg_bytes})

    scan_requested_handler.handle(
        {"documentId": "doc-1", "accountId": "acc-1", "storageKeyQuarantine": "quarantine/acc-1/doc-1.jpg", "mimeType": "image/jpeg"},
        queue_client,
        storage,
        _config(),
    )

    queue_name, payload = queue_client.published[0]
    assert payload["scanResult"] == "CLEAN"
    assert payload["storageKeyProcessing"] == "processing/acc-1/doc-1.jpg"
    # Normalization re-encodes the JPEG, so the bytes differ from the input.
    assert storage.objects["processing/acc-1/doc-1.jpg"] != jpeg_bytes


def test_an_unexpected_failure_republishes_failed_not_silence(monkeypatch):
    queue_client = _RecordingQueueClient()
    storage = _FakeStorageClient()  # empty -> download() raises KeyError

    scan_requested_handler.handle(
        {"documentId": "doc-1", "accountId": "acc-1", "storageKeyQuarantine": "missing-key", "mimeType": "application/pdf"},
        queue_client,
        storage,
        _config(),
    )

    queue_name, payload = queue_client.published[0]
    assert payload["scanResult"] == "FAILED"
    assert payload["documentId"] == "doc-1"


def _tiny_real_pdf(page_count: int) -> bytes:
    import io

    from pypdf import PdfWriter

    writer = PdfWriter()
    for _ in range(page_count):
        writer.add_blank_page(width=200, height=200)
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


def _tiny_real_jpeg() -> bytes:
    import io

    from PIL import Image

    image = Image.new("RGB", (50, 50), color=(10, 20, 30))
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG")
    return buffer.getvalue()
