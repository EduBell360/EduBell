"""Real Azure Service Bus QueueClient (spec §6, §24).

Code-complete once azure-servicebus is installed (see pyproject.toml [azure]
extra, included in the Docker image) and
AZURE_SERVICE_BUS_CONNECTION_STRING is set. Implemented fully in Part 17
alongside the real Node<->worker round trip.
"""

from __future__ import annotations

import logging
from typing import Any

from ..config import WorkerConfig
from .base import Handler

logger = logging.getLogger(__name__)


class AzureServiceBusQueueClient:
    def __init__(self, config: WorkerConfig) -> None:
        if not config.azure_service_bus_connection_string:
            raise RuntimeError(
                "AzureServiceBusQueueClient selected (QUEUE_PROVIDER=azure-service-bus) but "
                "AZURE_SERVICE_BUS_CONNECTION_STRING is not set. See .env.example."
            )
        self._config = config

    def subscribe(self, queue_name: str, handler: Handler) -> None:
        raise NotImplementedError("AzureServiceBusQueueClient.subscribe lands in Part 17.")

    def publish(self, queue_name: str, payload: dict[str, Any]) -> None:
        raise NotImplementedError("AzureServiceBusQueueClient.publish lands in Part 17.")

    def run_forever(self) -> None:
        raise NotImplementedError("AzureServiceBusQueueClient.run_forever lands in Part 17.")
