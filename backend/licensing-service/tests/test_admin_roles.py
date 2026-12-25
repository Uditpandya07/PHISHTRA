"""An admin's tokens never grant more than the role the settings give that admin."""

from __future__ import annotations

import json

import pytest
from httpx import AsyncClient, Response
from sqlalchemy.ext.asyncio import AsyncSession

from src.auth import AdminRole, create_access_token
from src.config import settings
from src.routes.users import _create_user_jwt

from .conftest import create_user

pytestmark = [pytest.mark.asyncio, pytest.mark.usefixtures("clears_database")]

PASSWORD = "test-password"


def _set_admins(monkeypatch: pytest.MonkeyPatch, roles: dict[str, str]) -> None:
    admins = {name: {"password": PASSWORD, "role": role} for name, role in roles.items()}
    monkeypatch.setattr(settings, "admin_credentials", json.dumps(admins))


@pytest.fixture(autouse=True)
def admins(monkeypatch: pytest.MonkeyPatch) -> None:
    _set_admins(monkeypatch, {"boss": "admin", "helper": "support", "viewer": "read_only"})


async def _login(client: AsyncClient, username: str, password: str = PASSWORD) -> dict[str, str]:
    response = await client.post(
        "/api/v1/auth/login", json={"username": username, "password": password}
    )
    assert response.status_code == 200
    return response.json()


async def _refresh(client: AsyncClient, token: str) -> Response:
    return await client.post("/api/v1/auth/refresh", json={"refresh_token": token})


async def _use_admin_only_route(client: AsyncClient, token: str) -> int:
    response = await client.post(
        "/api/v1/licenses/generate",
        json={"product_tier": "browser"},
        headers={"Authorization": f"Bearer {token}"},
    )
    return response.status_code


@pytest.mark.parametrize(
    ("username", "role", "admin_only_status"),
    [("boss", "admin", 200), ("helper", "support", 403), ("viewer", "read_only", 403)],
)
async def test_refresh_keeps_the_role(
    client: AsyncClient, username: str, role: str, admin_only_status: int
) -> None:
    tokens = await _login(client, username)

    refreshed = (await _refresh(client, tokens["refresh_token"])).json()

    assert refreshed["role"] == role
    assert await _use_admin_only_route(client, refreshed["access_token"]) == admin_only_status


async def test_refresh_token_used_directly_grants_only_the_role(client: AsyncClient) -> None:
    tokens = await _login(client, "helper")

    assert await _use_admin_only_route(client, tokens["refresh_token"]) == 403


async def test_token_that_claims_too_much(client: AsyncClient) -> None:
    """Refresh tokens issued by older versions last seven days and all claim the admin role."""
    old_token = create_access_token("helper", AdminRole.ADMIN)

    assert await _use_admin_only_route(client, old_token) == 403
    assert (await _refresh(client, old_token)).json()["role"] == "support"


async def test_removed_admin_is_signed_out(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    tokens = await _login(client, "boss")

    _set_admins(monkeypatch, {"helper": "support"})

    assert await _use_admin_only_route(client, tokens["access_token"]) == 401
    assert (await _refresh(client, tokens["refresh_token"])).status_code == 401


async def test_customer_with_an_admins_name_is_no_admin(
    client: AsyncClient, test_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    customer = await create_user(test_session, "customer")
    _set_admins(monkeypatch, {customer.username: "admin"})
    token = _create_user_jwt(customer)

    assert await _use_admin_only_route(client, token) == 401
    assert (await _refresh(client, token)).status_code == 401


async def test_single_admin_with_the_api_key_can_refresh(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The setup without PG_LICENSING_ADMIN_CREDENTIALS."""
    monkeypatch.setattr(settings, "admin_credentials", "")
    tokens = await _login(client, "admin", settings.admin_api_key)

    refreshed = (await _refresh(client, tokens["refresh_token"])).json()

    assert await _use_admin_only_route(client, refreshed["access_token"]) == 200
