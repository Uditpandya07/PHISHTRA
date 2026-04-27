"""Authentication dependencies for the licensing service.

RULE-A1: Admin portal MUST require authentication. No publicly accessible admin endpoint.
"""

from __future__ import annotations

from fastapi import Depends, HTTPException, status
from fastapi.security import APIKeyHeader

from src.config import settings

admin_key_header = APIKeyHeader(name="X-Admin-Key", auto_error=False)


async def require_admin_key(
    admin_key: str | None = Depends(admin_key_header),
) -> None:
    """Require a valid admin API key for privileged operations.

    Raises HTTP 401 if the key is missing or invalid.

    This is a stub implementation for MVP. Production should use
    JWT-based authentication with role-based access control.
    """
    if admin_key is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Missing X-Admin-Key header",
        )

    if admin_key != settings.admin_api_key:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid admin API key",
        )
