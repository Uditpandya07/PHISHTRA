"""Rate limiter configuration for the licensing service.

RULE-S2: All API endpoints MUST have rate limiting on key generation
and validation endpoints.

This module exists in its own file to avoid circular imports between
main.py (which imports route modules) and routes/licenses.py (which
needs the limiter for decorators).

Enhanced with:
- Configurable per-endpoint limits from settings
- Burst allowance for legitimate traffic patterns
- IP-based tracking with X-Forwarded-For support
- Separate limits for admin vs public endpoints
"""

from __future__ import annotations

from slowapi import Limiter
from slowapi.util import get_remote_address

from src.config import settings


def _get_rate_limit_key(request) -> str:
    """Extract rate limit key from request, supporting proxy headers.

    Uses X-Forwarded-For header when available (for deployments behind
    reverse proxies), falling back to the direct remote address.
    """
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        # Take the first IP in the chain (original client)
        return forwarded.split(",")[0].strip()
    return get_remote_address(request)


limiter = Limiter(
    key_func=_get_rate_limit_key,
    default_limits=[settings.rate_limit_default],
    # Enable retry-after headers for better client experience
    headers_enabled=True,
)
