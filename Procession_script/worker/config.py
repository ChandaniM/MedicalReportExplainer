"""Worker configuration, read and validated once from environment variables."""

from functools import lru_cache
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

Effort = Literal["low", "medium", "high", "xhigh", "max"]


class Settings(BaseSettings):
    """Every setting the worker reads. Missing required values stop startup."""

    model_config = SettingsConfigDict(extra="ignore")

    database_url: str
    worker_id: str = Field(default_factory=lambda: __import__("socket").gethostname())
    worker_poll_seconds: float = 2.0
    stale_job_minutes: int = 10
    log_level: str = "INFO"

    s3_endpoint: str | None = None
    s3_region: str = "ap-south-1"
    s3_bucket: str
    s3_access_key: str
    s3_secret_key: str
    s3_force_path_style: bool = False

    ai_provider: Literal["mock", "anthropic"] = "mock"
    anthropic_api_key: str | None = None
    anthropic_model: str = "claude-opus-5-5"
    extract_effort: Effort = "high"
    explain_effort: Effort = "medium"
    ai_timeout_seconds: float = 300.0
    ai_max_retries: int = 2


@lru_cache
def get_settings() -> Settings:
    """Return the cached settings so the environment is parsed once."""
    return Settings()  # type: ignore[call-arg]  # values come from the environment
