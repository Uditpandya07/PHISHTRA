"""Signing in as an admin, with a password or with the API key."""

from __future__ import annotations

import json

import pytest
from httpx import AsyncClient, Response

from src.config import settings

pytestmark = pytest.mark.asyncio


async def _sign_in(client: AsyncClient, password: str) -> Response:
    return await client.post(
        "/api/v1/auth/login",
        content=json.dumps({"username": "admin", "password": password}),
        headers={"Content-Type": "application/json"},
    )


# The last one is half of an emoji, which cannot be encoded as UTF-8.
@pytest.mark.parametrize("password", ["wrong", "p\u00e9", "\u5bc6\u7801", "\ud83d"])
async def test_wrong_password_is_refused_whatever_its_characters(
    client: AsyncClient, password: str
) -> None:
    assert (await _sign_in(client, password)).status_code == 401


async def test_password_may_contain_any_characters(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    admins = {"admin": {"password": "p\u00e9-\u5bc6\u7801", "role": "admin"}}
    monkeypatch.setattr(settings, "admin_credentials", json.dumps(admins))

    assert (await _sign_in(client, "p\u00e9-\u5bc6\u7801")).status_code == 200


@pytest.mark.parametrize("key", [b"wrong", "p\u00e9".encode()])
async def test_wrong_api_key_is_refused_whatever_its_characters(
    client: AsyncClient, key: bytes
) -> None:
    response = await client.get("/api/v1/admin/analytics", headers=[(b"X-Admin-Key", key)])

    assert response.status_code == 403
