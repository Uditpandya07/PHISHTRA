"""Tests for the health-check endpoint."""

from __future__ import annotations

import pytest
from httpx import AsyncClient, Response


async def _preflight(client: AsyncClient, origin: str) -> Response:
    """Ask, as a browser does, whether a page from this origin may call the API."""
    return await client.options(
        "/health", headers={"Origin": origin, "Access-Control-Request-Method": "GET"}
    )


@pytest.mark.asyncio
async def test_health_endpoint(client: AsyncClient) -> None:
    """The /health endpoint should return 200 with service info."""
    response = await client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert data["service"] == "phishtra-licensing"
    assert data["version"] == "0.1.0"


@pytest.mark.asyncio
async def test_health_cors_headers(client: AsyncClient) -> None:
    """The /health endpoint should include CORS headers for our own website."""
    response = await _preflight(client, "https://phishtra.amplify.app")
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "https://phishtra.amplify.app"


@pytest.mark.asyncio
async def test_other_websites_may_not_call_the_api(client: AsyncClient) -> None:
    response = await _preflight(client, "https://phishtra.example.com")
    assert response.status_code == 400
    assert "access-control-allow-origin" not in response.headers
