from __future__ import annotations

from ...config import WorkerConfig
from .base import AIProvider
from .claude_provider import ClaudeProvider
from .null_ai_provider import NullAIProvider


def get_ai_provider(config: WorkerConfig) -> AIProvider:
    if config.ai_provider == "null":
        return NullAIProvider()
    return ClaudeProvider(config)
