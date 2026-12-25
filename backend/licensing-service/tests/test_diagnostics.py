"""Tests for the admin's view of the database."""

from __future__ import annotations

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from src.models import User

from .conftest import ADMIN_HEADERS


@pytest.mark.asyncio
async def test_table_view_shows_accounts_without_their_secrets(
    client: AsyncClient, test_session: AsyncSession
) -> None:
    test_session.add(
        User(
            username="shown@phishtra-test.com",
            password_hash="hidden-password-hash",
            security_answer_hash="hidden-answer-hash",
        )
    )
    await test_session.flush()

    response = await client.get("/api/v1/admin/diagnostics/db-tables", headers=ADMIN_HEADERS)

    assert response.status_code == 200
    assert "shown@phishtra-test.com" in response.text
    assert "hidden-" not in response.text
