"""Only a license's owner can replace its key, and the new key stands for the same purchase."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.models import License, User

from .conftest import auth_headers

pytestmark = [pytest.mark.asyncio, pytest.mark.usefixtures("clears_database")]


async def _add_license(session: AsyncSession, owner: User | None, **fields) -> License:
    license_ = License(
        license_key=License.generate_license_key(),
        product_tier="browser",
        username=owner.username if owner else None,
        **fields,
    )
    session.add(license_)
    await session.commit()
    return license_


async def _keys_by_status(session: AsyncSession) -> list[tuple[str, str]]:
    result = await session.execute(select(License).execution_options(populate_existing=True))
    return sorted((license_.license_key, license_.status) for license_ in result.scalars())


async def _activate(client: AsyncClient, license_: License, device: str, **body: str) -> Response:
    return await client.post(
        "/api/v1/licenses/activate",
        json={"license_key": license_.license_key, "device_fingerprint": device, **body},
    )


async def _regenerate(client: AsyncClient, caller: User | None, **body: str) -> Response:
    headers = auth_headers(caller) if caller else {}
    return await client.post("/api/v1/licenses/regenerate", json=body, headers=headers)


@pytest.mark.parametrize("named_by", ["license_key", "email"])
@pytest.mark.parametrize("caller, expected_status", [("anonymous", 401), ("stranger", 200)])
async def test_nobody_else_can_regenerate(
    client: AsyncClient,
    test_session: AsyncSession,
    owner: User,
    stranger: User,
    caller: str,
    expected_status: int,
    named_by: str,
) -> None:
    license_ = await _add_license(test_session, owner)
    before = await _keys_by_status(test_session)
    body = {named_by: license_.license_key if named_by == "license_key" else owner.email}

    response = await _regenerate(client, stranger if caller == "stranger" else None, **body)

    assert response.status_code == expected_status
    assert not response.json().get("success")
    assert await _keys_by_status(test_session) == before


async def test_new_key_stands_for_the_same_purchase(
    client: AsyncClient, test_session: AsyncSession, owner: User
) -> None:
    purchase = {
        "plan_tier": "pro_shield",
        "max_devices": 5,
        "payment_txn_id": "cs_paid",
        "expiry_date": datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(days=5),
    }
    old = await _add_license(test_session, owner, **purchase)

    first = (await _regenerate(client, owner, license_key=old.license_key)).json()

    result = await test_session.execute(
        select(License).where(License.license_key == first["new_license_key"])
    )
    new = result.scalar_one()
    assert new.username == owner.username
    assert {name: getattr(new, name) for name in purchase} == purchase
    second = (await _regenerate(client, owner, email=owner.email)).json()
    assert second["success"], "the owner must be able to replace the new key too"


async def test_email_does_not_choose_between_several_licenses(
    client: AsyncClient, test_session: AsyncSession, owner: User
) -> None:
    await _add_license(test_session, owner)
    second = await _add_license(test_session, owner)
    before = await _keys_by_status(test_session)

    by_email = (await _regenerate(client, owner, email=owner.email)).json()

    assert not by_email["success"]
    assert "license key" in by_email["message"]
    assert await _keys_by_status(test_session) == before
    by_key = (await _regenerate(client, owner, license_key=second.license_key)).json()
    assert by_key["success"]


@pytest.mark.parametrize("status", ["revoked", "paused", "regenerated"])
async def test_withdrawn_key_cannot_be_brought_back(
    client: AsyncClient, test_session: AsyncSession, owner: User, status: str
) -> None:
    license_ = await _add_license(test_session, owner, status=status)

    regenerated = await _regenerate(client, owner, license_key=license_.license_key)
    activated = await _activate(client, license_, "device")

    assert not regenerated.json()["success"]
    assert not activated.json()["success"]
    assert await _keys_by_status(test_session) == [(license_.license_key, status)]


async def test_first_activation_registers_the_owner(
    client: AsyncClient, test_session: AsyncSession, owner: User
) -> None:
    license_ = await _add_license(test_session, None)

    await _activate(client, license_, "first device", name=owner.email)

    regenerated = await _regenerate(client, owner, license_key=license_.license_key)
    assert regenerated.json()["success"]


@pytest.mark.parametrize("max_devices", [1, 5])
async def test_later_activation_does_not_become_the_owner(
    client: AsyncClient, test_session: AsyncSession, stranger: User, max_devices: int
) -> None:
    license_ = await _add_license(test_session, None, max_devices=max_devices)
    await _activate(client, license_, "first device")

    await _activate(client, license_, "another device", name=stranger.email)

    regenerated = await _regenerate(client, stranger, license_key=license_.license_key)
    assert not regenerated.json()["success"]
