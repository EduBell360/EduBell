from __future__ import annotations

import pytest

from src.providers.ai.retry import retry_with_backoff


class _StatusError(Exception):
    def __init__(self, status_code: int) -> None:
        super().__init__(f"status {status_code}")
        self.status_code = status_code


class _ConnectionError(Exception):
    pass


class _ValidationError(Exception):
    pass


def test_returns_immediately_on_success_no_sleep_called():
    sleeps: list[float] = []
    result = retry_with_backoff(lambda: "ok", sleep=sleeps.append)
    assert result == "ok"
    assert sleeps == []


def test_retries_a_retryable_status_code_then_succeeds():
    attempts = {"count": 0}

    def flaky():
        attempts["count"] += 1
        if attempts["count"] < 3:
            raise _StatusError(429)
        return "ok"

    sleeps: list[float] = []
    result = retry_with_backoff(flaky, base_delay_seconds=1.0, sleep=sleeps.append)

    assert result == "ok"
    assert attempts["count"] == 3
    # Exponential: attempt 0 fails -> sleep 1s, attempt 1 fails -> sleep 2s, attempt 2 succeeds.
    assert sleeps == [1.0, 2.0]


def test_gives_up_after_max_attempts_and_raises_the_last_error():
    def always_fails():
        raise _StatusError(503)

    with pytest.raises(_StatusError) as exc_info:
        retry_with_backoff(always_fails, max_attempts=3, base_delay_seconds=0.01, sleep=lambda _: None)

    assert exc_info.value.status_code == 503


def test_does_not_retry_a_non_retryable_status_code():
    attempts = {"count": 0}

    def bad_request():
        attempts["count"] += 1
        raise _StatusError(400)

    with pytest.raises(_StatusError):
        retry_with_backoff(bad_request, sleep=lambda _: None)

    # Never retried -- a 400 will just fail again identically.
    assert attempts["count"] == 1


def test_does_not_retry_an_unlisted_exception_type():
    attempts = {"count": 0}

    def validation_failure():
        attempts["count"] += 1
        raise _ValidationError("bad schema")

    with pytest.raises(_ValidationError):
        retry_with_backoff(validation_failure, sleep=lambda _: None)

    assert attempts["count"] == 1


def test_retries_a_connection_error_via_retryable_exception_types():
    attempts = {"count": 0}

    def flaky_connection():
        attempts["count"] += 1
        if attempts["count"] < 2:
            raise _ConnectionError("network blip")
        return "ok"

    result = retry_with_backoff(
        flaky_connection,
        retryable_exception_types=(_ConnectionError,),
        sleep=lambda _: None,
    )

    assert result == "ok"
    assert attempts["count"] == 2
