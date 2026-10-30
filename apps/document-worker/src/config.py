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
    # Cost-reduction cutover off Azure Service Bus (fixed monthly cost
    # regardless of usage) — see HttpPollingQueueClient. api_base_url is
    # where the worker reaches apps/api's internal queue endpoints;
    # internal_worker_secret authenticates it (Decision D4: the worker still
    # never touches Postgres directly, only this HTTP surface).
    api_base_url: str | None
    internal_worker_secret: str | None
    storage_provider: str
    local_storage_root: str
    r2_account_id: str | None
    r2_access_key_id: str | None
    r2_secret_access_key: str | None
    r2_bucket_name: str | None
    r2_endpoint: str | None
    azure_storage_connection_string: str | None
    azure_storage_container_name: str | None
    ocr_provider: str
    paddleocr_lang: str
    ocr_confidence_threshold: float
    normalize_max_dimension_px: int
    normalize_jpeg_quality: int
    ai_provider: str
    claude_api_key: str | None
    claude_model: str
    ai_prompt_schema_version: str
    azure_foundry_endpoint: str | None
    azure_foundry_api_key: str | None
    azure_foundry_api_version: str
    azure_foundry_deployment_text: str | None
    azure_foundry_deployment_vision: str | None
    clamav_host: str
    clamav_port: int
    upload_max_pdf_pages: int
    pii_redaction_provider: str
    azure_language_endpoint: str | None


def load_config() -> WorkerConfig:
    return WorkerConfig(
        queue_provider=os.environ.get("QUEUE_PROVIDER", "local"),
        local_queue_root=os.environ.get("LOCAL_QUEUE_ROOT", "./.local-queue"),
        api_base_url=os.environ.get("API_BASE_URL"),
        internal_worker_secret=os.environ.get("INTERNAL_WORKER_SECRET"),
        storage_provider=os.environ.get("STORAGE_PROVIDER", "local"),
        local_storage_root=os.environ.get("LOCAL_STORAGE_ROOT", "./storage/local"),
        r2_account_id=os.environ.get("R2_ACCOUNT_ID"),
        r2_access_key_id=os.environ.get("R2_ACCESS_KEY_ID"),
        r2_secret_access_key=os.environ.get("R2_SECRET_ACCESS_KEY"),
        r2_bucket_name=os.environ.get("R2_BUCKET_NAME"),
        r2_endpoint=os.environ.get("R2_ENDPOINT"),
        azure_storage_connection_string=os.environ.get("AZURE_STORAGE_CONNECTION_STRING"),
        azure_storage_container_name=os.environ.get("AZURE_STORAGE_CONTAINER_NAME"),
        ocr_provider=os.environ.get("OCR_PROVIDER", "paddleocr"),
        paddleocr_lang=os.environ.get("PADDLEOCR_LANG", "en"),
        ocr_confidence_threshold=float(os.environ.get("OCR_CONFIDENCE_THRESHOLD", "0.6")),
        normalize_max_dimension_px=int(os.environ.get("NORMALIZE_MAX_DIMENSION_PX", "4000")),
        normalize_jpeg_quality=int(os.environ.get("NORMALIZE_JPEG_QUALITY", "85")),
        ai_provider=os.environ.get("AI_PROVIDER", "claude"),
        claude_api_key=os.environ.get("CLAUDE_API_KEY"),
        claude_model=os.environ.get("CLAUDE_MODEL", "claude-sonnet-4-5"),
        ai_prompt_schema_version=os.environ.get("AI_PROMPT_SCHEMA_VERSION", "v1"),
        azure_foundry_endpoint=os.environ.get("AZURE_FOUNDRY_ENDPOINT"),
        azure_foundry_api_key=os.environ.get("AZURE_FOUNDRY_API_KEY"),
        azure_foundry_api_version=os.environ.get("AZURE_FOUNDRY_API_VERSION", "2024-10-21"),
        azure_foundry_deployment_text=os.environ.get("AZURE_FOUNDRY_DEPLOYMENT_TEXT"),
        azure_foundry_deployment_vision=os.environ.get("AZURE_FOUNDRY_DEPLOYMENT_VISION"),
        clamav_host=os.environ.get("CLAMAV_HOST", "localhost"),
        clamav_port=int(os.environ.get("CLAMAV_PORT", "3310")),
        upload_max_pdf_pages=int(os.environ.get("UPLOAD_MAX_PDF_PAGES", "30")),
        pii_redaction_provider=os.environ.get("PII_REDACTION_PROVIDER", "none"),
        azure_language_endpoint=os.environ.get("AZURE_LANGUAGE_ENDPOINT"),
    )
