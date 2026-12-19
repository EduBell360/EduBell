"""No-op PIIRedactionProvider — returns every line unchanged. The only
implementation until name/phone masking is built in our own code.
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
