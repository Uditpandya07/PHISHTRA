"""The /api/v1/users/{username} routes serve only the signed-in owner of that account."""

from __future__ import annotations

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.models import CustomRule, License, User

from .conftest import auth_headers, create_user

pytestmark = [pytest.mark.asyncio, pytest.mark.usefixtures("clears_database")]

NEW_RULE = {"domain": "evil.example", "action": "allow"}


@pytest_asyncio.fixture
async def owner(test_session: AsyncSession) -> User:
    return await create_user(test_session, "owner")


@pytest_asyncio.fixture
async def stranger(test_session: AsyncSession) -> User:
    return await create_user(test_session, "stranger")


@pytest_asyncio.fixture
async def rule(test_session: AsyncSession, owner: User) -> CustomRule:
    rule = CustomRule(username=owner.username, domain="bank.example", action="block")
    test_session.add(rule)
    await test_session.commit()
    return rule


async def _rules(session: AsyncSession, owner: User) -> list[tuple[str, str]]:
    result = await session.execute(select(CustomRule).where(CustomRule.username == owner.username))
    return [(r.domain, r.action) for r in result.scalars()]


@pytest.mark.parametrize("caller, expected_status", [("anonymous", 401), ("stranger", 403)])
@pytest.mark.parametrize(
    "method, path, body",
    [
        ("GET", "rules", None),
        ("POST", "rules", NEW_RULE),
        ("DELETE", "rules/{rule_id}", None),
        ("GET", "profile", None),
        ("PUT", "profile", {"full_name": "Hijacked"}),
        ("GET", "licenses", None),
    ],
)
async def test_only_the_owner_is_served(
    client: AsyncClient,
    test_session: AsyncSession,
    owner: User,
    stranger: User,
    rule: CustomRule,
    caller: str,
    expected_status: int,
    method: str,
    path: str,
    body: dict | None,
) -> None:
    response = await client.request(
        method,
        f"/api/v1/users/{owner.username}/{path.format(rule_id=rule.id)}",
        json=body,
        headers=auth_headers(stranger) if caller == "stranger" else {},
    )

    assert response.status_code == expected_status
    assert await _rules(test_session, owner) == [("bank.example", "block")]
    await test_session.refresh(owner)
    assert owner.full_name == "Owner"


async def test_owner_can_manage_rules(client: AsyncClient, owner: User) -> None:
    url = f"/api/v1/users/{owner.username}/rules"

    assert (await client.post(url, json=NEW_RULE, headers=auth_headers(owner))).status_code == 200
    [created] = (await client.get(url, headers=auth_headers(owner))).json()
    assert (created["domain"], created["action"]) == ("evil.example", "allow")

    assert (await client.delete(f"{url}/{created['id']}", headers=auth_headers(owner))).status_code == 200
    assert (await client.get(url, headers=auth_headers(owner))).json() == []


async def test_owner_cannot_delete_a_strangers_rule_through_their_own_path(
    client: AsyncClient, test_session: AsyncSession, owner: User, stranger: User, rule: CustomRule
) -> None:
    await client.delete(f"/api/v1/users/{stranger.username}/rules/{rule.id}", headers=auth_headers(stranger))

    assert await _rules(test_session, owner) == [("bank.example", "block")]


async def test_owner_can_read_profile_and_licenses(
    client: AsyncClient, test_session: AsyncSession, owner: User
) -> None:
    key = License.generate_license_key()
    test_session.add(
        License(license_key=key, product_tier="browser", status="active", username=owner.username)
    )
    await test_session.commit()

    profile = await client.get(f"/api/v1/users/{owner.username}/profile", headers=auth_headers(owner))
    licenses = await client.get(f"/api/v1/users/{owner.username}/licenses", headers=auth_headers(owner))

    assert profile.json()["email"] == owner.email
    assert [lic["license_key"] for lic in licenses.json()] == [key]


async def test_owner_may_use_either_username_or_email_in_the_path(
    client: AsyncClient, test_session: AsyncSession
) -> None:
    """Accounts created before email sign-up have a username that differs from their email."""
    user = User(username="legacy", email="legacy@phishtra-test.com", password_hash="unused")
    test_session.add(user)
    await test_session.commit()

    for identifier in (user.username, user.email):
        response = await client.get(f"/api/v1/users/{identifier}/profile", headers=auth_headers(user))
        assert response.status_code == 200
        assert response.json()["username"] == user.username
