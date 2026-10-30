"""Shared retry-with-backoff helper for AI provider calls (Phase 2 load
resilience of the Azure production plan). Provider-agnostic — takes a
plain callable rather than depending on any specific vendor SDK's
exception types, since Claude and Azure Foundry each expose their own
exception hierarchy.

Retries are capped and only fire for genuinely transient failures (rate
limits, server-side 5xx, connection blips) — never for a validation
failure, which is a data problem, not a transient one, and retrying it
just wastes a paid API call for no benefit.
"""

from __future__ import annotations

import logging
import time
from collections.abc import Callable
from typing import TypeVar

logger = logging.getLogger(__name__)

T = TypeVar("T")

DEFAULT_RETRYABLE_STATUS_CODES = frozenset({429, 500, 502, 503, 504})


def retry_with_backoff(
    fn: Callable[[], T],
    *,
    max_attempts: int = 3,
    base_delay_seconds: float = 1.0,
    retryable_status_codes: frozenset[int] = DEFAULT_RETRYABLE_STATUS_CODES,
    retryable_exception_types: tuple[type[Exception], ...] = (),
    sleep: Callable[[float], None] = time.sleep,
) -> T:
    """Calls fn(), retrying on transient failures with exponential backoff
    (base_delay * 2**attempt — attempts 0/1/2 wait ~1s/2s/4s by default).

    A failure is retryable if either:
    - it's an instance of one of `retryable_exception_types` (connection-
      level errors with no HTTP status, e.g. anthropic.APIConnectionError
      / openai.APIConnectionError), or
    - it exposes a `.status_code` attribute in `retryable_status_codes`
      (rate limits, server-side 5xx) — both Anthropic's and OpenAI's SDKs
      (the latter is what Azure OpenAI/Foundry clients use) expose this
      the same way, so this one check covers both providers with no
      vendor-specific import in this module.

    Anything else (a 400/401/403/404, a validation failure, a bug) raises
    immediately on the first attempt — retrying those wastes a paid call
    and will just fail again identically.
    """
    last_error: Exception | None = None
    for attempt in range(max_attempts):
        try:
            return fn()
        except Exception as exc:
            status_code = getattr(exc, "status_code", None)
            is_retryable = isinstance(exc, retryable_exception_types) or status_code in retryable_status_codes
            if not is_retryable or attempt == max_attempts - 1:
                raise
            last_error = exc
            delay = base_delay_seconds * (2**attempt)
            logger.warning(
                "Retryable AI provider error (attempt %d/%d, status=%s) — retrying in %.1fs: %s",
                attempt + 1,
                max_attempts,
                status_code,
                delay,
                exc,
            )
            sleep(delay)
    # Unreachable in practice (the loop above always returns or raises),
    # but keeps type checkers happy and guards against a future refactor bug.
    assert last_error is not None
    raise last_error
