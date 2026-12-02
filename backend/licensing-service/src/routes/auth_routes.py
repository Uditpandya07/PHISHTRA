"""Authentication route handlers for the licensing service.

Provides login and token refresh endpoints for admin users.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel

from src.auth import LoginRequest, TokenResponse, login, refresh_token
from src.rate_limit import limiter

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


class RefreshTokenRequest(BaseModel):
    """Refresh token request schema."""

    refresh_token: str


def _set_session_cookie(response: Response, access_token: str) -> None:
    """Set an HttpOnly, Secure, SameSite=None session cookie for cross-origin HTTPS clients."""
    response.set_cookie(
        key="phishtra_session",
        value=access_token,
        httponly=True,
        secure=True,
        samesite="none",
        path="/",
        max_age=3600 * 24,
    )


@router.post(
    "/login",
    response_model=TokenResponse,
    status_code=status.HTTP_200_OK,
    summary="Admin login",
    description="Authenticate with username and password to receive JWT tokens. "
    "Rate-limited to prevent brute-force attacks.",
)
@limiter.limit("5/minute")
async def login_endpoint(
    request: Request,
    response: Response,
    req: LoginRequest,
) -> TokenResponse:
    """Authenticate admin user and return JWT access and refresh tokens."""
    tokens = await login(request, req)
    _set_session_cookie(response, tokens.access_token)
    return tokens


@router.post(
    "/refresh",
    response_model=TokenResponse,
    status_code=status.HTTP_200_OK,
    summary="Refresh access token",
    description="Use a valid refresh token to obtain new access and refresh tokens.",
)
async def refresh_endpoint(
    request: Request,
    response: Response,
    req: RefreshTokenRequest,
) -> TokenResponse:
    """Refresh an expired access token using a valid refresh token."""
    tokens = await refresh_token(req.refresh_token)
    _set_session_cookie(response, tokens.access_token)
    return tokens


@router.post(
    "/logout",
    status_code=status.HTTP_200_OK,
    summary="Logout",
    description="Clear the HttpOnly session cookie.",
)
async def logout_endpoint(response: Response) -> dict[str, str]:
    """Clear the browser session cookie."""
    response.delete_cookie(key="phishtra_session", path="/", secure=True, samesite="none")
    return {"status": "logged_out"}
