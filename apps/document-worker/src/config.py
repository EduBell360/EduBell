"""Environment configuration for the document worker.

Mirrors the relevant subset of the root .env.example / packages/config env
schema. Kept as a plain dataclass (no shared code across the Node/Python
boundary, per Decision D4) rather than importing the TypeScript schema.
"""

from __future__ import annotations

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class WorkerConfig:
    queue_provider: str
    local_queue_root: str
    azure_service_bus_connection_string: str | None
    storage_provider: str
    local_storage_root: str
    r2_account_id: str | None
    r2_access_key_id: str | None
    r2_secret_access_key: str | None
    r2_bucket_name: str | None
    r2_endpoint: str | None
    ocr_provider: str
    paddleocr_lang: str
    ai_provider: str
    claude_api_key: str | None
    claude_model: str
    ai_prompt_schema_version: str
    clamav_host: str
    clamav_port: int


def load_config() -> WorkerConfig:
    return WorkerConfig(
        queue_provider=os.environ.get("QUEUE_PROVIDER", "local"),
        local_queue_root=os.environ.get("LOCAL_QUEUE_ROOT", "./.local-queue"),
        azure_service_bus_connection_string=os.environ.get("AZURE_SERVICE_BUS_CONNECTION_STRING"),
        storage_provider=os.environ.get("STORAGE_PROVIDER", "local"),
        local_storage_root=os.environ.get("LOCAL_STORAGE_ROOT", "./storage/local"),
        r2_account_id=os.environ.get("R2_ACCOUNT_ID"),
        r2_access_key_id=os.environ.get("R2_ACCESS_KEY_ID"),
        r2_secret_access_key=os.environ.get("R2_SECRET_ACCESS_KEY"),
        r2_bucket_name=os.environ.get("R2_BUCKET_NAME"),
        r2_endpoint=os.environ.get("R2_ENDPOINT"),
        ocr_provider=os.environ.get("OCR_PROVIDER", "paddleocr"),
        paddleocr_lang=os.environ.get("PADDLEOCR_LANG", "en"),
        ai_provider=os.environ.get("AI_PROVIDER", "claude"),
        claude_api_key=os.environ.get("CLAUDE_API_KEY"),
        claude_model=os.environ.get("CLAUDE_MODEL", "claude-sonnet-4-5"),
        ai_prompt_schema_version=os.environ.get("AI_PROMPT_SCHEMA_VERSION", "v1"),
        clamav_host=os.environ.get("CLAMAV_HOST", "localhost"),
        clamav_port=int(os.environ.get("CLAMAV_PORT", "3310")),
    )
