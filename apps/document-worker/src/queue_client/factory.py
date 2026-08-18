from __future__ import annotations

from ..config import WorkerConfig
from .azure_service_bus_client import AzureServiceBusQueueClient
from .base import QueueClient
from .filesystem_queue_client import FileQueueClient
from .local_queue_client import LocalQueueClient


def get_queue_client(config: WorkerConfig) -> QueueClient:
    if config.queue_provider == "azure-service-bus":
        return AzureServiceBusQueueClient(config)
    if config.queue_provider == "local-fs":
        return FileQueueClient(config)
    return LocalQueueClient()
