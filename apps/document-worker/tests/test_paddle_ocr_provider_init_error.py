"""Regression test for a real production incident: the worker's base image
was missing libGL.so.1 (needed transitively by opencv-python, which
paddleocr/paddlex import), so the very first real `from paddleocr import
PaddleOCR` in a process raised ImportError partway through PaddleX's own
module-level init — which left `paddleocr` out of `sys.modules` (Python only
caches a *successful* import) while PaddleX's internal "already initialized"
guard stayed latched. Every later call in that same process then retried the
same broken import and got a useless "PDX has already been initialized"
RuntimeError instead of the real ImportError, for the life of the process.

`_get_engine()` must instead cache the first failure and re-raise it
directly on every later call, never retrying construction in-process. These
tests inject a fake `paddleocr` module into `sys.modules` so the real (heavy,
not installed in this test environment) package is never needed.
"""

from __future__ import annotations

import sys
import types

import pytest

from src.providers.ocr.paddle_ocr_provider import OCRInitializationError, PaddleOCRProvider


def _install_fake_paddleocr_module(construct):
    module = types.ModuleType("paddleocr")
    module.PaddleOCR = construct
    sys.modules["paddleocr"] = module


@pytest.fixture(autouse=True)
def _cleanup_fake_module():
    yield
    sys.modules.pop("paddleocr", None)


def test_caches_and_reraises_the_original_error_without_retrying_construction():
    call_count = 0

    def construct(**kwargs):
        nonlocal call_count
        call_count += 1
        raise ImportError("libGL.so.1: cannot open shared object file: No such file or directory")

    _install_fake_paddleocr_module(construct)
    provider = PaddleOCRProvider()

    with pytest.raises(ImportError, match="libGL.so.1"):
        provider._get_engine()
    assert call_count == 1

    # A second (and third) call must not retry construction -- it must raise
    # immediately with the original error surfaced, never a generic
    # "already initialized" style message that hides the real cause.
    for _ in range(2):
        with pytest.raises(OCRInitializationError) as exc_info:
            provider._get_engine()
        assert "libGL.so.1" in str(exc_info.value)
        assert exc_info.value.__cause__ is not None
    assert call_count == 1


def test_succeeds_normally_and_caches_the_engine_on_success():
    call_count = 0
    fake_engine = object()

    def construct(**kwargs):
        nonlocal call_count
        call_count += 1
        return fake_engine

    _install_fake_paddleocr_module(construct)
    provider = PaddleOCRProvider()

    assert provider._get_engine() is fake_engine
    assert provider._get_engine() is fake_engine
    assert call_count == 1
