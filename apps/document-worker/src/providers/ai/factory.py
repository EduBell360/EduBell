from __future__ import annotations

from ...config import WorkerConfig
from .azure_foundry_provider import AzureFoundryProvider
from .base import AIProvider
from .claude_provider import ClaudeProvider
from .fixture_ai_provider import FixtureAIProvider
from .null_ai_provider import NullAIProvider


def get_ai_provider(config: WorkerConfig) -> AIProvider:
    if config.ai_provider == "null":
        return NullAIProvider()
    if config.ai_provider == "fixture":
        return FixtureAIProvider()
    if config.ai_provider == "azure-foundry":
        return AzureFoundryProvider(config)
    return ClaudeProvider(config)
