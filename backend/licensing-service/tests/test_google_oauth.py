"""Tests for Google OAuth Sign-In endpoints in licensing-service."""

from __future__ import annotations

import time
import pytest
from fastapi import HTTPException
from httpx import ASGITransport, AsyncClient

from src.main import app
from src.routes import users as users_route


@pytest.mark.asyncio
async def test_google_oauth_config_and_unconfigured_503(monkeypatch):
    monkeypatch.setattr(users_route.settings, "google_client_id", "")
    monkeypatch.delenv("PG_LICENSING_GOOGLE_CLIENT_ID", raising=False)
    monkeypatch.delenv("GOOGLE_CLIENT_ID", raising=False)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        cfg_resp = await client.get("/api/v1/users/oauth/google/config")
        assert cfg_resp.status_code == 200
        assert cfg_resp.json() == {"enabled": False, "client_id": ""}

        login_resp = await client.post(
            "/api/v1/users/google",
            json={"credential": "x" * 30},
        )
        assert login_resp.status_code == 503


@pytest.mark.asyncio
async def test_google_oauth_creates_and_logs_in_user(monkeypatch):
    client_id = "1234567890-testclient.apps.googleusercontent.com"
    monkeypatch.setattr(users_route.settings, "google_client_id", client_id)

    import uuid
    unique_email = f"oauth.{uuid.uuid4().hex[:8]}@gmail.com"

    async def fake_verify(id_token: str, expected_client_id: str) -> dict:
        assert expected_client_id == client_id
        if id_token == "bad-audience-token-0000000000":
            raise HTTPException(status_code=401, detail="Google token audience mismatch")
        return {
            "aud": client_id,
            "iss": "https://accounts.google.com",
            "email": unique_email,
            "email_verified": "true",
            "name": "OAuth Tester",
            "exp": str(int(time.time()) + 3600),
        }

    monkeypatch.setattr(users_route, "_verify_google_id_token", fake_verify)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        cfg_resp = await client.get("/api/v1/users/oauth/google/config")
        assert cfg_resp.status_code == 200
        assert cfg_resp.json() == {"enabled": True, "client_id": client_id}

        # Bad audience fails closed
        bad_resp = await client.post(
            "/api/v1/users/google",
            json={"credential": "bad-audience-token-0000000000"},
        )
        assert bad_resp.status_code == 401

        # First sign-in creates verified user
        r1 = await client.post(
            "/api/v1/users/google",
            json={"credential": "valid-google-id-token-00000000"},
        )
        assert r1.status_code == 200
        body1 = r1.json()
        assert body1["email"] == unique_email
        assert body1["full_name"] == "OAuth Tester"
        assert body1["is_new_user"] is True
        assert body1["access_token"]

        # Second sign-in reuses existing user
        r2 = await client.post(
            "/api/v1/users/google",
            json={"credential": "valid-google-id-token-00000000"},
        )
        assert r2.status_code == 200
        body2 = r2.json()
        assert body2["is_new_user"] is False
        assert body2["access_token"]
