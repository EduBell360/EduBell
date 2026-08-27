"""Real Azure Service Bus QueueClient (spec §6, §24; Phase 2/3 of the Azure
production plan — see infrastructure/azure/main.bicep for the 4 queues this
provisions, each with maxDeliveryCount=5/lockDuration=1min).

subscribe() only registers a handler (matching every other QueueClient in
this module — LocalQueueClient/FileQueueClient); run_forever() is what
actually starts consuming, one background thread per subscribed queue
(the azure-servicebus SDK's receiver is bound to exactly one queue, and
this worker's existing style is threaded, not asyncio — see
FileQueueClient's own threading.Event-based stop() for the established
pattern this mirrors).

Message bodies are explicit JSON strings on the wire, not each SDK's own
AMQP object marshalling — mirrors
apps/api/src/providers/queue/azure-service-bus.provider.ts's identical
choice (see that file's comment for the cross-language interop reasoning).
"""

from __future__ import annotations

import json
import logging
import threading
from typing import Any

from ..config import WorkerConfig
from .base import Handler

logger = logging.getLogger(__name__)

# How long a single receive_messages() call blocks waiting for messages
# before returning (possibly empty) and re-checking the stop event — keeps
# stop() responsive instead of blocking indefinitely on an idle queue.
RECEIVE_MAX_WAIT_SECONDS = 5.0
RECEIVE_BATCH_SIZE = 10


def _decode_body(raw_body: Any) -> str:
    """ServiceBusReceivedMessage.body is documented as `bytes or
    Iterable[bytes]` for the DATA body type this client always sends —
    normalize either shape to a decoded str before json.loads-ing it."""
    if isinstance(raw_body, (bytes, bytearray)):
        return bytes(raw_body).decode("utf-8")
    return b"".join(raw_body).decode("utf-8")


class AzureServiceBusQueueClient:
    def __init__(self, config: WorkerConfig) -> None:
        if not config.azure_service_bus_connection_string:
            raise RuntimeError(
                "AzureServiceBusQueueClient selected (QUEUE_PROVIDER=azure-service-bus) but "
                "AZURE_SERVICE_BUS_CONNECTION_STRING is not set. See .env.example."
            )
        self._config = config
        self._handlers: dict[str, list[Handler]] = {}
        self._stop_event = threading.Event()
        self._client = None  # lazily constructed to avoid the import cost when unused

    def _get_client(self):
        if self._client is None:
            from azure.servicebus import (
                ServiceBusClient,  # deferred: optional/heavy dependency, only needed on this path
            )

            self._client = ServiceBusClient.from_connection_string(self._config.azure_service_bus_connection_string)
        return self._client

    def subscribe(self, queue_name: str, handler: Handler) -> None:
        self._handlers.setdefault(queue_name, []).append(handler)
        logger.info("Subscribed to queue '%s' (Azure Service Bus)", queue_name)

    def publish(self, queue_name: str, payload: dict[str, Any]) -> None:
        from azure.servicebus import ServiceBusMessage

        client = self._get_client()
        with client.get_queue_sender(queue_name) as sender:
            sender.send_messages(ServiceBusMessage(json.dumps(payload)))

    def run_forever(self) -> None:
        queue_names = list(self._handlers.keys())
        logger.info("AzureServiceBusQueueClient consuming %d queue(s): %s", len(queue_names), queue_names)
        threads = [
            threading.Thread(target=self._consume_queue, args=(queue_name,), daemon=True, name=f"sb-consume-{queue_name}")
            for queue_name in queue_names
        ]
        for t in threads:
            t.start()
        for t in threads:
            t.join()

    def stop(self) -> None:
        self._stop_event.set()

    def _consume_queue(self, queue_name: str) -> None:
        client = self._get_client()
        with client.get_queue_receiver(queue_name, max_wait_time=RECEIVE_MAX_WAIT_SECONDS) as receiver:
            while not self._stop_event.is_set():
                messages = receiver.receive_messages(max_message_count=RECEIVE_BATCH_SIZE, max_wait_time=RECEIVE_MAX_WAIT_SECONDS)
                for message in messages:
                    try:
                        body = json.loads(_decode_body(message.body))
                        for handler in self._handlers.get(queue_name, []):
                            handler(body)
                        receiver.complete_message(message)
                    except Exception:
                        # Abandon (not dead-letter directly) -- Service Bus
                        # itself moves the message to the dead-letter
                        # sub-queue once maxDeliveryCount is exhausted (5,
                        # per main.bicep), so a single bad message retries a
                        # bounded number of times rather than either looping
                        # forever or getting permanently dropped on its very
                        # first failure. Mirrors FileQueueClient's identical
                        # per-message exception isolation -- one bad message
                        # can never wedge this loop or take down the process.
                        logger.exception(
                            "Handler for '%s' message %s (delivery_count=%s) raised — abandoning",
                            queue_name,
                            message.message_id,
                            message.delivery_count,
                        )
                        receiver.abandon_message(message)
