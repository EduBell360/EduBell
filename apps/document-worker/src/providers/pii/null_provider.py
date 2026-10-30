"""Test/offline PIIRedactionProvider — returns every line unchanged instead
of calling Azure AI Language. This is the default (PII_REDACTION_PROVIDER=none)
so the feature ships inert until real Azure Language credentials are
configured, mirroring how EMAIL_PROVIDER=console shipped inert until a real
SMTP password was supplied.
"""

from __future__ import annotations

import logging

from .base import PIIRedactionProvider, RedactionResult

logger = logging.getLogger(__name__)


class NullPIIProvider(PIIRedactionProvider):
    def redact_lines(self, lines: list[str]) -> list[RedactionResult]:
        if lines:
            logger.warning("NullPIIProvider.redact_lines called (%d line(s)) — returning unredacted (no-op).", len(lines))
        return [{"redacted_text": line, "entities": []} for line in lines]
