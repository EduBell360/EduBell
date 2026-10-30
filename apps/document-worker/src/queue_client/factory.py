from ..config import WorkerConfig
from .base import QueueClient
from .filesystem_queue_client import FileQueueClient
from .http_polling_queue_client import HttpPollingQueueClient
from .local_queue_client import LocalQueueClient


def get_queue_client(config: WorkerConfig) -> QueueClient:
    if config.queue_provider == "postgres":
        return HttpPollingQueueClient(config)
    if config.queue_provider == "local-fs":
        return FileQueueClient(config)
    return LocalQueueClient()
