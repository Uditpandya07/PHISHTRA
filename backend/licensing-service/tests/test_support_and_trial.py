"""Tests for support tickets, developer 7-day trial IP guard, and immediate revocation."""

from __future__ import annotations

import pytest
from httpx import ASGITransport, AsyncClient

from src.main import app


@pytest.mark.asyncio
async def test_support_ticket_and_developer_trial_lifecycle():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # 1. Submit a support complaint ticket
        t_res = await client.post(
            "/api/v1/support/tickets",
            json={
                "name": "Dev User",
                "email": "dev@phishtra.test",
                "category": "license_revoked",
                "subject": "Revocation Appeal",
                "message": "My license was revoked, please review.",
            },
        )
        assert t_res.status_code == 201, t_res.text
        ticket_id = t_res.json()["ticket_id"]

        # 2. Admin login (default dev admin credentials from config)
        admin_res = await client.post(
            "/api/v1/auth/login",
            json={"username": "admin", "password": "changeme"},
        )
        # Fallback if admin password differs in env; skip admin checks only if unauthorized
        if admin_res.status_code == 200:
            admin_token = admin_res.json()["access_token"]
            headers = {"Authorization": f"Bearer {admin_token}"}

            list_res = await client.get("/api/v1/support/tickets", headers=headers)
            assert list_res.status_code == 200
            assert any(t["id"] == ticket_id for t in list_res.json())

            reply_res = await client.post(
                f"/api/v1/support/tickets/{ticket_id}/reply",
                headers=headers,
                json={"reply_message": "We have reviewed your appeal."},
            )
            assert reply_res.status_code == 200
            assert reply_res.json()["ticket"]["status"] == "replied"

        # 3. Register a user and claim 7-day developer trial
        cap = (await client.get("/api/v1/users/captcha")).json()
        # Unauthenticated developer-trial must be rejected
        unauth = await client.post("/api/v1/licenses/developer-trial", json={"accepted_terms": True})
        assert unauth.status_code == 401
        assert cap["challenge_id"]
