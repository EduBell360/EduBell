"""Real production QueueClient (cost-reduction cutover off Azure Service
Bus, which had a fixed monthly cost regardless of usage). Decision D4 (the
worker has no Postgres access at all) still holds — this client never
touches the database; it polls/publishes through apps/api's internal queue
HTTP endpoints (apps/api/src/internal-queue/) instead, authenticated with a
shared-secret bearer token (INTERNAL_WORKER_SECRET).

Uses only the standard library (urllib.request) rather than adding a
requests/httpx dependency — this is a low-frequency polling loop with no
need for connection pooling or async, so stdlib is enough.

subscribe()/run_forever()/stop() mirror azure_service_bus_client.py's
threaded shape (one background thread per subscribed queue, a
threading.Event for graceful shutdown) exactly, since main.py's shutdown
handler duck-types a `.stop()` method across whichever QueueClient is active.
"""

from __future__ import annotations

import json
import logging
import threading
import urllib.error
import urllib.request
from typing import Any

from ..config import WorkerConfig
from .base import Handler

logger = logging.getLogger(__name__)

POLL_INTERVAL_SECONDS = 0.5
REQUEST_TIMEOUT_SECONDS = 10.0


class HttpPollingQueueClient:
    def __init__(self, config: WorkerConfig) -> None:
        if not config.api_base_url or not config.internal_worker_secret:
            raise RuntimeError(
                "HttpPollingQueueClient selected (QUEUE_PROVIDER=postgres) but API_BASE_URL/"
                "INTERNAL_WORKER_SECRET are not both set. See .env.example."
            )
        self._config = config
        # API_BASE_URL is the bare host (matches apps/mobile/src/api/client.ts's
        # identical apiBaseUrl convention) — apps/api's bootstrap.ts sets a
        # global 'api' prefix plus URI versioning defaulting to v1, so every
        # real route (including internal-queue's) lives under /api/v1.
        # Confirmed live in staging: forgetting this 404'd every poll.
        self._api_base_url = f"{config.api_base_url.rstrip('/')}/api/v1"
        self._handlers: dict[str, list[Handler]] = {}
        self._stop_event = threading.Event()

    def subscribe(self, queue_name: str, handler: Handler) -> None:
        self._handlers.setdefault(queue_name, []).append(handler)
        logger.info("Subscribed to queue '%s' (HTTP polling)", queue_name)

    def publish(self, queue_name: str, payload: dict[str, Any]) -> None:
        self._request("POST", f"/internal/queue/{queue_name}/enqueue", body=payload)

    def run_forever(self) -> None:
        queue_names = list(self._handlers.keys())
        logger.info("HttpPollingQueueClient consuming %d queue(s): %s", len(queue_names), queue_names)
        threads = [
            threading.Thread(target=self._poll_queue, args=(queue_name,), daemon=True, name=f"http-poll-{queue_name}")
            for queue_name in queue_names
        ]
        for t in threads:
            t.start()
        for t in threads:
            t.join()

    def stop(self) -> None:
        self._stop_event.set()

    def _poll_queue(self, queue_name: str) -> None:
        while not self._stop_event.is_set():
            try:
                message = self._request("GET", f"/internal/queue/{queue_name}/poll")
            except Exception:
                # A transient network/API blip shouldn't kill this thread —
                # log and retry next tick, same posture as a bad message
                # below (never let one failure wedge the poll loop).
                logger.exception("Poll of '%s' failed", queue_name)
                self._stop_event.wait(POLL_INTERVAL_SECONDS)
                continue

            if message is None:
                self._stop_event.wait(POLL_INTERVAL_SECONDS)
                continue

            message_id = message["id"]
            try:
                for handler in self._handlers.get(queue_name, []):
                    handler(message["payload"])
                self._request("POST", f"/internal/queue/{queue_name}/{message_id}/complete")
            except Exception:
                logger.exception(
                    "Handler for '%s' message %s (attempt %s) raised — failing",
                    queue_name,
                    message_id,
                    message.get("attemptCount"),
                )
                self._request("POST", f"/internal/queue/{queue_name}/{message_id}/fail")

    def _request(self, method: str, path: str, body: dict[str, Any] | None = None) -> dict[str, Any] | None:
        url = f"{self._api_base_url}{path}"
        data = json.dumps(body).encode("utf-8") if body is not None else None
        request = urllib.request.Request(
            url,
            data=data,
            method=method,
            headers={
                "Authorization": f"Bearer {self._config.internal_worker_secret}",
                "Content-Type": "application/json",
            },
        )
        try:
            with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT_SECONDS) as response:
                if response.status == 204:
                    return None
                raw = response.read()
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as error:
            if error.code == 204:
                return None
            raise
