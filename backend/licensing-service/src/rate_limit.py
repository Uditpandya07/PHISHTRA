"""Rate limiter configuration for the licensing service.

RULE-S2: All API endpoints MUST have rate limiting on key generation
and validation endpoints.

This module exists in its own file to avoid circular imports between
main.py (which imports route modules) and routes/licenses.py (which
needs the limiter for decorators).
"""

from __future__ import annotations

from slowapi import Limiter
from slowapi.util import get_remote_address

limiter = Limiter(key_func=get_remote_address, default_limits=["60/minute"])
