"""Application configuration loaded from environment variables."""

from __future__ import annotations

from ipaddress import IPv4Network, IPv6Network, ip_network

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings


def parse_networks(value: str) -> list[IPv4Network | IPv6Network]:
    """Parse a comma-separated list of IP addresses and CIDR ranges."""
    return [ip_network(entry.strip(), strict=False) for entry in value.split(",") if entry.strip()]


def is_placeholder(secret: str) -> bool:
    """Tell whether a secret is blank or one of the public defaults below."""
    secret = secret.strip()
    return not secret or secret.lower().startswith("change-me") or secret.endswith("...")


class Settings(BaseSettings):
    """Configuration for the licensing service.

    All values are loaded from environment variables with sensible defaults
    for local development. Never commit production secrets to git.
    """

    # Only "development" may run with the placeholder secrets below.
    environment: str = "production"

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

    # Reverse proxies whose X-Forwarded-For header is believed, as comma-separated
    # IPs or CIDR ranges. Empty means the header is always ignored.
    trusted_proxies: str = ""

    # License defaults
    license_expiry_days: int = 30
    # How long a license bought through Stripe outlasts the period that was paid for. Stripe
    # charges for a renewal only after the old period has ended, and the apps ask people to
    # renew once fewer than 8 days are left.
    renewal_grace_days: int = 10
    license_regeneration_limit: int = 3

    # Secrets (these placeholders are public; see _refuse_placeholder_secrets)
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
    rate_limit_login_account: str = "20/hour"

    # Payment (Stripe)
    stripe_api_key: str = "sk_test_..."
    stripe_webhook_secret: str = "whsec_..."

    # Google OAuth (Google Identity Services)
    google_client_id: str = ""

    model_config = {
        "env_prefix": "PG_LICENSING_",
        "env_file": ".env",
        "extra": "ignore",
        # Startup errors are logged, and by default they quote the values, secrets included.
        "hide_input_in_errors": True,
    }

    @property
    def is_development(self) -> bool:
        return self.environment.strip().lower() == "development"

    @field_validator("trusted_proxies")
    @classmethod
    def _check_trusted_proxies(cls, value: str) -> str:
        parse_networks(value)
        return value

    @model_validator(mode="after")
    def _refuse_placeholder_secrets(self) -> Settings:
        if self.is_development:
            return self
        unusable = [
            f"PG_LICENSING_{name.upper()}"
            for name in ("secret_key", "admin_api_key")
            if is_placeholder(getattr(self, name))
        ]
        if unusable:
            raise ValueError(
                f"Refusing to start: set {' and '.join(unusable)} to a private random value. "
                "For local development only, set PG_LICENSING_ENVIRONMENT=development instead."
            )
        return self


settings = Settings()
