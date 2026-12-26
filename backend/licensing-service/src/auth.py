"""Authentication dependencies for the licensing service.

RULE-A1: Admin portal MUST require authentication. No publicly accessible admin endpoint.

Production-hardened authentication using JWT-based tokens with:
- Token generation with configurable expiry
- Role-based access control (admin, support, read-only)
- Token refresh capability
- Rate-limited login endpoint
- Audit logging for authentication events
"""

from __future__ import annotations

import hmac
import logging
from datetime import datetime, timedelta, timezone
from enum import Enum
from typing import Any, Literal

import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import APIKeyHeader, HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ValidationError

from src.config import settings

logger = logging.getLogger(__name__)

# ── Token Configuration ──────────────────────────────────────────────────────

ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60  # 1 hour
REFRESH_TOKEN_EXPIRE_DAYS = 7


class AdminRole(str, Enum):
    """Role-based access control levels for admin users."""

    ADMIN = "admin"  # Full access: generate, revoke, unbind, analytics
    SUPPORT = "support"  # Limited access: list, validate lookup
    READ_ONLY = "read_only"  # Read-only: analytics, list only


# ── Token Schemas ────────────────────────────────────────────────────────────

# Access tokens open the admin routes, refresh tokens only get new tokens.
TokenType = Literal["access", "refresh"]


class TokenPayload(BaseModel):
    """Payload structure for JWT tokens."""

    sub: str  # Subject (admin username)
    role: AdminRole
    type: TokenType
    exp: datetime
    iat: datetime
    jti: str | None = None  # Token ID for revocation tracking


class LoginRequest(BaseModel):
    """Login request schema."""

    username: str
    password: str


class TokenResponse(BaseModel):
    """Token response schema."""

    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int = ACCESS_TOKEN_EXPIRE_MINUTES * 60
    role: AdminRole


# ── Token Management ─────────────────────────────────────────────────────────


def _get_admin_credentials() -> dict[str, dict[str, Any]]:
    """Retrieve admin credentials from settings.

    Supports multiple admin users with different roles.
    Format in environment variable PG_LICENSING_ADMIN_CREDENTIALS:
    JSON string: {"admin_user": {"password": "hash", "role": "admin"}, ...}

    Falls back to legacy admin_api_key for backward compatibility.
    """
    import json

    raw = settings.admin_credentials
    if raw:
        try:
            return json.loads(raw)
        except (json.JSONDecodeError, TypeError):
            logger.warning("Failed to parse admin_credentials, falling back to legacy config")

    # Legacy fallback: single admin with the admin_api_key
    admin_info = {
        "password": settings.admin_api_key,
        "role": AdminRole.ADMIN.value,
    }
    return {
        "admin": admin_info,
        "admin@phishtra.com": admin_info,
    }


def _get_role(admin: dict[str, Any]) -> AdminRole:
    """Return the role in one admin's credentials."""
    return AdminRole(admin.get("role", AdminRole.ADMIN.value))


def _is_same_secret(given: str, expected: str) -> bool:
    """Compare two secrets in constant time.

    They are compared as bytes, because compare_digest() raises an error for non-ASCII text.
    """
    given_bytes, expected_bytes = (
        text.encode("utf-8", "surrogatepass") for text in (given, expected)
    )
    return hmac.compare_digest(given_bytes, expected_bytes)


def create_access_token(username: str, role: AdminRole) -> str:
    """Create a JWT access token.

    Args:
        username: Admin username
        role: Admin role for RBAC

    Returns:
        Encoded JWT token string
    """
    import uuid

    now = datetime.now(timezone.utc)
    payload = TokenPayload(
        sub=username,
        role=role,
        type="access",
        exp=now + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES),
        iat=now,
        jti=str(uuid.uuid4()),
    )
    return jwt.encode(
        payload.model_dump(),
        settings.secret_key,
        algorithm=ALGORITHM,
    )


def create_refresh_token(username: str, role: AdminRole) -> str:
    """Create a JWT refresh token with longer expiry.

    Args:
        username: Admin username
        role: Admin role for RBAC

    Returns:
        Encoded JWT refresh token string
    """
    import uuid

    now = datetime.now(timezone.utc)
    payload = TokenPayload(
        sub=username,
        role=role,
        type="refresh",
        exp=now + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS),
        iat=now,
        jti=str(uuid.uuid4()),
    )
    return jwt.encode(
        payload.model_dump(),
        settings.secret_key,
        algorithm=ALGORITHM,
    )


def verify_token(token: str, expected_type: TokenType) -> TokenPayload:
    """Verify and decode an admin's JWT token.

    Args:
        token: JWT token string
        expected_type: The kind of token that is good for this purpose

    Returns:
        Decoded TokenPayload, with the role the admin has now

    Raises:
        HTTPException: If token is invalid, expired, malformed, of the other kind, or not from
            a current admin
    """
    try:
        claims = jwt.decode(
            token,
            settings.secret_key,
            algorithms=[ALGORITHM],
        )
        payload = TokenPayload(**claims)
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token has expired. Please login again.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    except jwt.InvalidTokenError as e:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid token: {str(e)}",
            headers={"WWW-Authenticate": "Bearer"},
        )
    except ValidationError:
        # Customer tokens are signed with the same key but have no admin role. Admin tokens from
        # older versions do not say which kind they are.
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not an admin token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if payload.type != expected_type:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Not a valid {expected_type} token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Take the role from the settings, not the token: the admin may have been removed or given
    # another role since.
    admin = _get_admin_credentials().get(payload.sub)
    if admin is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unknown admin. Please login again.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    payload.role = _get_role(admin)
    return payload


# ── Authentication Dependencies ──────────────────────────────────────────────

# Support both header-based (legacy) and bearer token auth
bearer_scheme = HTTPBearer(auto_error=False)
admin_key_header = APIKeyHeader(name="X-Admin-Key", auto_error=False)


async def authenticate_admin(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    admin_key: str | None = Depends(admin_key_header),
) -> TokenPayload:
    """Authenticate admin user via JWT bearer token or legacy API key.

    Supports two authentication methods:
    1. Bearer token (JWT) - preferred for production
    2. X-Admin-Key header - legacy support for scripts

    Returns:
        TokenPayload with user info and role

    Raises:
        HTTPException: If authentication fails
    """
    # Method 1: Legacy API key header (Check this first to allow easy override)
    if admin_key is not None:
        if _is_same_secret(admin_key, settings.admin_api_key):
            # Legacy key maps to full admin role
            return TokenPayload(
                sub="legacy-admin",
                role=AdminRole.ADMIN,
                type="access",
                exp=datetime.now(timezone.utc) + timedelta(hours=1),
                iat=datetime.now(timezone.utc),
            )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid admin API key",
        )

    # Method 2: JWT Bearer token
    if credentials is not None:
        try:
            return verify_token(credentials.credentials, "access")
        except HTTPException:
            raise
        except Exception as e:
            logger.warning("Bearer token validation failed: %s", str(e))
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid authentication token",
                headers={"WWW-Authenticate": "Bearer"},
            )

    # No authentication provided
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Authentication required. Provide a Bearer token or X-Admin-Key header.",
        headers={"WWW-Authenticate": "Bearer"},
    )


# ── Role-Based Access Control ────────────────────────────────────────────────


def require_role(*roles: AdminRole):
    """Dependency factory that requires specific admin roles.

    Usage:
        @router.get("/admin/analytics")
        async def analytics(_admin: TokenPayload = Depends(require_role(AdminRole.ADMIN, AdminRole.READ_ONLY))):
            ...

    Args:
        *roles: Allowed AdminRole values

    Returns:
        Dependency callable that validates the user's role
    """

    async def _role_checker(
        token: TokenPayload = Depends(authenticate_admin),
    ) -> TokenPayload:
        if token.role not in roles:
            logger.warning(
                "Access denied for user '%s' with role '%s' (required: %s)",
                token.sub,
                token.role.value,
                [r.value for r in roles],
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Insufficient permissions. Required role: {', '.join(r.value for r in roles)}",
            )
        return token

    return _role_checker


# ── Login Endpoint Handler ───────────────────────────────────────────────────


async def login(request: Request, req: LoginRequest) -> TokenResponse:
    """Authenticate admin user and return JWT tokens.

    This is called from the login route handler.
    Validates credentials against configured admin users.

    Args:
        request: FastAPI request object
        req: Login request with username and password

    Returns:
        TokenResponse with access and refresh tokens

    Raises:
        HTTPException: If credentials are invalid
    """
    credentials = _get_admin_credentials()

    user = credentials.get(req.username)
    if user is None:
        logger.warning("Login attempt for unknown user: %s", req.username)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password",
        )

    # In production, use bcrypt or argon2 for password hashing
    # For now, constant-time comparison to mitigate timing attacks
    if not _is_same_secret(req.password, user["password"]):
        logger.warning("Failed login attempt for user: %s", req.username)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password",
        )

    role = _get_role(user)

    access_token = create_access_token(req.username, role)
    refresh_token = create_refresh_token(req.username, role)

    logger.info("Successful login for user: %s (role: %s)", req.username, role.value)

    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        role=role,
    )


async def refresh_token(refresh_token_str: str) -> TokenResponse:
    """Refresh an expired access token using a valid refresh token.

    Args:
        refresh_token_str: The refresh token string

    Returns:
        TokenResponse with new access and refresh tokens
    """
    payload = verify_token(refresh_token_str, "refresh")

    # Create new tokens
    new_access = create_access_token(payload.sub, payload.role)
    new_refresh = create_refresh_token(payload.sub, payload.role)

    return TokenResponse(
        access_token=new_access,
        refresh_token=new_refresh,
        role=payload.role,
    )
