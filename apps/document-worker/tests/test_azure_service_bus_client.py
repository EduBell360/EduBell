"""Real azure-servicebus needs a live namespace — everything below mocks
azure.servicebus's ServiceBusClient/ServiceBusMessage directly (the client
under test imports them lazily from inside its own methods, so patching the
azure.servicebus module's attributes, not the client module's, is what
actually takes effect).
"""

from __future__ import annotations

import json
from unittest.mock import MagicMock, patch

import pytest

from src.config import WorkerConfig
from src.queue_client.azure_service_bus_client import (
    AzureServiceBusQueueClient,
    _decode_body,
)


def _config(queue_provider: str = "azure-service-bus", conn_str: str | None = "Endpoint=sb://fake") -> WorkerConfig:
    return WorkerConfig(
        queue_provider=queue_provider,
        local_queue_root="./.local-queue",
        azure_service_bus_connection_string=conn_str,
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


def _fake_context_manager(target: MagicMock) -> MagicMock:
    target.__enter__.return_value = target
    target.__exit__.return_value = False
    return target


def test_raises_a_readable_error_when_connection_string_missing():
    with pytest.raises(RuntimeError, match="AZURE_SERVICE_BUS_CONNECTION_STRING"):
        AzureServiceBusQueueClient(_config(conn_str=None))


def test_decode_body_handles_a_single_bytes_object():
    assert _decode_body(b'{"a": 1}') == '{"a": 1}'


def test_decode_body_handles_an_iterable_of_bytes_chunks():
    assert _decode_body([b'{"a": ', b"1}"]) == '{"a": 1}'


def test_publish_sends_a_json_encoded_message():
    fake_sender = _fake_context_manager(MagicMock())
    fake_client = MagicMock()
    fake_client.get_queue_sender.return_value = fake_sender

    with (
        patch("azure.servicebus.ServiceBusClient") as mock_client_cls,
        patch("azure.servicebus.ServiceBusMessage") as mock_message_cls,
    ):
        mock_client_cls.from_connection_string.return_value = fake_client
        mock_message_cls.side_effect = lambda body: body  # identity stand-in, assert on the raw body directly

        client = AzureServiceBusQueueClient(_config())
        client.publish("document.scan.requested", {"documentId": "doc-1"})

    fake_client.get_queue_sender.assert_called_once_with("document.scan.requested")
    fake_sender.send_messages.assert_called_once_with(json.dumps({"documentId": "doc-1"}))


def _fake_message(body: bytes, message_id: str = "msg-1", delivery_count: int = 1):
    message = MagicMock()
    message.body = body
    message.message_id = message_id
    message.delivery_count = delivery_count
    return message


def test_consume_loop_completes_the_message_when_the_handler_succeeds():
    fake_receiver = _fake_context_manager(MagicMock())
    message = _fake_message(json.dumps({"documentId": "doc-1"}).encode("utf-8"))

    call_count = {"n": 0}

    def fake_receive_messages(**_kwargs):
        call_count["n"] += 1
        if call_count["n"] == 1:
            return [message]
        client_under_test.stop()
        return []

    fake_receiver.receive_messages.side_effect = fake_receive_messages
    fake_client = MagicMock()
    fake_client.get_queue_receiver.return_value = fake_receiver

    received: list[dict] = []

    with patch("azure.servicebus.ServiceBusClient") as mock_client_cls:
        mock_client_cls.from_connection_string.return_value = fake_client
        client_under_test = AzureServiceBusQueueClient(_config())
        client_under_test.subscribe("document.scan.completed", received.append)
        client_under_test.run_forever()

    assert received == [{"documentId": "doc-1"}]
    fake_receiver.complete_message.assert_called_once_with(message)
    fake_receiver.abandon_message.assert_not_called()


def test_consume_loop_abandons_the_message_when_the_handler_raises():
    fake_receiver = _fake_context_manager(MagicMock())
    message = _fake_message(json.dumps({"documentId": "doc-1"}).encode("utf-8"))

    call_count = {"n": 0}

    def fake_receive_messages(**_kwargs):
        call_count["n"] += 1
        if call_count["n"] == 1:
            return [message]
        client_under_test.stop()
        return []

    fake_receiver.receive_messages.side_effect = fake_receive_messages
    fake_client = MagicMock()
    fake_client.get_queue_receiver.return_value = fake_receiver

    def failing_handler(_body):
        raise ValueError("boom")

    with patch("azure.servicebus.ServiceBusClient") as mock_client_cls:
        mock_client_cls.from_connection_string.return_value = fake_client
        client_under_test = AzureServiceBusQueueClient(_config())
        client_under_test.subscribe("document.scan.completed", failing_handler)
        client_under_test.run_forever()

    # Abandoned, not dead-lettered directly -- Service Bus's own
    # maxDeliveryCount setting (main.bicep) drives retry-then-dead-letter,
    # matching FileQueueClient's identical per-message exception isolation:
    # one bad message never wedges the loop or crashes the process.
    fake_receiver.abandon_message.assert_called_once_with(message)
    fake_receiver.complete_message.assert_not_called()
