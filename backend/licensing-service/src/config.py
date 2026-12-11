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
        "postgresql+asyncpg://postgres:postgres@localhost:5432/phishtra_licensing"
    )
    database_url_sync: str = (
        "postgresql+psycopg2://postgres:postgres@localhost:5432/phishtra_licensing"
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

    # Admin credentials for JWT authentication
    # JSON string: {"admin_user": {"password": "hash", "role": "admin"}, ...}
    # Falls back to admin_api_key if not set
    admin_credentials: str = ""

    # JWT token configuration
    access_token_expire_minutes: int = 60
    refresh_token_expire_days: int = 7

    # Rate limiting
    rate_limit_default: str = "60/minute"
    rate_limit_validate: str = "30/minute"
    rate_limit_generate: str = "10/minute"
    rate_limit_activate: str = "20/minute"
    rate_limit_regenerate: str = "5/minute"
    rate_limit_revoke: str = "20/minute"
    rate_limit_unbind: str = "10/minute"
    rate_limit_login: str = "5/minute"

    # Payment (Stripe)
    stripe_api_key: str = "sk_test_..."
    stripe_webhook_secret: str = "whsec_..."

    # Google OAuth (Google Identity Services)
    google_client_id: str = ""

    model_config = {"env_prefix": "PG_LICENSING_", "env_file": ".env", "extra": "ignore"}


settings = Settings()
