"""Tests for the 30-day free trial that a device starts on its own."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.models import Trial

pytestmark = pytest.mark.asyncio

DEVICE = {"device_fingerprint": "a-phone"}


async def _start(client: AsyncClient) -> dict:
    response = await client.post("/api/v1/trials/start", json=DEVICE)
    assert response.status_code == 200
    return response.json()


async def _validate(client: AsyncClient, trial_token: str) -> dict:
    response = await client.post("/api/v1/trials/validate", json={**DEVICE, "trial_token": trial_token})
    assert response.status_code == 200
    return response.json()


@pytest.mark.parametrize(
    "hours_left, state, days",
    [(720, "trial_active", 30), (25, "trial_active", 2), (1, "trial_active", 1), (-1, "trial_expired", 0)],
)
async def test_trial_counts_a_day_that_has_begun(
    client: AsyncClient, test_session: AsyncSession, hours_left: int, state: str, days: int
) -> None:
    started = await _start(client)
    assert started["days_remaining"] == 30
    trial = (await test_session.execute(select(Trial))).scalar_one()
    trial.trial_end_date = datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(hours=hours_left)
    await test_session.flush()

    assert (await _start(client))["days_remaining"] == days
    answer = await _validate(client, started["trial_token"])
    assert (answer["state"], answer["days_remaining"]) == (state, days)
