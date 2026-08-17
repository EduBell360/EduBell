"""Part 1 smoke test: config loads and the local queue client can be
constructed, subscribed to, and delivers a message — proving the worker's
core wiring without needing Docker, PaddleOCR, or a Claude key.
"""

from __future__ import annotations

from src.config import load_config
from src.queue_client.factory import get_queue_client


def test_config_loads_with_dev_defaults(monkeypatch):
    monkeypatch.setenv("QUEUE_PROVIDER", "local")
    monkeypatch.setenv("STORAGE_PROVIDER", "local")
    config = load_config()
    assert config.queue_provider == "local"
    assert config.storage_provider == "local"


def test_local_queue_client_delivers_message(monkeypatch):
    monkeypatch.setenv("QUEUE_PROVIDER", "local")
    config = load_config()
    client = get_queue_client(config)

    received = []
    client.subscribe("test.topic", lambda msg: received.append(msg))
    client.publish("test.topic", {"hello": "world"})

    assert received == [{"hello": "world"}]
