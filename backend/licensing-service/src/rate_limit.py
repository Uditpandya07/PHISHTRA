"""Rate limiter configuration for the licensing service.

RULE-S2: All API endpoints MUST have rate limiting on key generation
and validation endpoints.

This module exists in its own file to avoid circular imports between
main.py (which imports route modules) and routes/licenses.py (which
needs the limiter for decorators).

Enhanced with:
- Configurable per-endpoint limits from settings
- Burst allowance for legitimate traffic patterns
- IP-based tracking that honours X-Forwarded-For from trusted proxies only
- Separate limits for admin vs public endpoints
"""

from __future__ import annotations

from limits import parse
from slowapi import Limiter
from slowapi.util import get_remote_address

from src.client_ip import get_client_ip
from src.config import settings


def _get_rate_limit_key(request) -> str:
    """Count requests per client IP address."""
    return get_client_ip(request) or get_remote_address(request)


limiter = Limiter(
    key_func=_get_rate_limit_key,
    default_limits=[settings.rate_limit_default],
    # Enable retry-after headers for better client experience
    headers_enabled=True,
)

# Password guesses against one customer account, whatever addresses they come from.
ACCOUNT_SIGN_IN_LIMIT = parse(settings.rate_limit_login_account)


def count_sign_in(account: str) -> bool:
    """Count an attempt to sign in. Return False if the account has had too many."""
    return limiter.limiter.hit(ACCOUNT_SIGN_IN_LIMIT, "sign-in", account)


def forget_sign_ins(account: str) -> None:
    """Start counting afresh, once the owner has signed in or reset the password."""
    limiter.limiter.clear(ACCOUNT_SIGN_IN_LIMIT, "sign-in", account)
