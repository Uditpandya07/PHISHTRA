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
    return await login(request, req)


@router.post(
    "/refresh",
    response_model=TokenResponse,
    status_code=status.HTTP_200_OK,
    summary="Refresh access token",
    description="Use a valid refresh token to obtain new access and refresh tokens.",
)
async def refresh_endpoint(
    request: Request,
    req: RefreshTokenRequest,
) -> TokenResponse:
    """Refresh an expired access token using a valid refresh token."""
    return await refresh_token(req.refresh_token)
