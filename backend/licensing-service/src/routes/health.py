"""Health-check endpoint for the licensing service."""

from __future__ import annotations

from fastapi import APIRouter

from src.schemas import HealthResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
async def health_check() -> HealthResponse:
    """Return service health status.

    This endpoint is used by load balancers and monitoring tools.
    It does not require authentication and does not access the database.
    """
    return HealthResponse()
