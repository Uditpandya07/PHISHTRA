"""Application configuration loaded from environment variables."""

from __future__ import annotations

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """Configuration for the licensing service.

    All values are loaded from environment variables with sensible defaults
    for local development. Never commit production secrets to git.
    """

    # Database
    database_url: str = (
        "postgresql+asyncpg://postgres:postgres@localhost:5432/phishguard_licensing"
    )
    database_url_sync: str = (
        "postgresql+psycopg2://postgres:postgres@localhost:5432/phishguard_licensing"
    )

    # Server
    host: str = "0.0.0.0"
    port: int = 8080
    log_level: str = "info"

    # License defaults
    license_expiry_days: int = 30
    license_regeneration_limit: int = 3

    # Secrets
    secret_key: str = "change-me-in-production"
    admin_api_key: str = "change-me-admin-key"

    # Payment (stub)
    payment_webhook_secret: str = "change-me-webhook-secret"

    model_config = {"env_prefix": "PG_LICENSING_", "env_file": ".env"}


settings = Settings()
