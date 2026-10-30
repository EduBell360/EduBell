from __future__ import annotations

from ...config import WorkerConfig
from .azure_language_provider import AzureLanguagePIIProvider
from .base import PIIRedactionProvider
from .null_provider import NullPIIProvider


def get_pii_provider(config: WorkerConfig) -> PIIRedactionProvider:
    if config.pii_redaction_provider == "azure-language":
        return AzureLanguagePIIProvider(config)
    return NullPIIProvider()
