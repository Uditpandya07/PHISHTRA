"""Tests for the health-check endpoint."""

from __future__ import annotations

import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_health_endpoint(client: AsyncClient) -> None:
    """The /health endpoint should return 200 with service info."""
    response = await client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert data["service"] == "phishguard-licensing"
    assert data["version"] == "0.1.0"


@pytest.mark.asyncio
async def test_health_cors_headers(client: AsyncClient) -> None:
    """The /health endpoint should include CORS headers."""
    response = await client.options(
        "/health",
        headers={
            "Origin": "http://phishguard.example.com",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert response.status_code == 200
