"""A client must not be able to choose its own IP address by sending X-Forwarded-For."""

from __future__ import annotations

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.config import settings
from src.main import app
from src.models import License, SupportTicket
from src.routes import licenses as licenses_route

from .conftest import auth_headers, create_user

pytestmark = [pytest.mark.asyncio, pytest.mark.usefixtures("clears_database")]

PEER = "192.0.2.10"
FORGED = "198.51.100.1"
TICKET = {
    "name": "Pat",
    "email": "pat@phishtra-test.com",
    "subject": "Help",
    "message": "Please help me.",
}


@pytest.fixture
def from_peer(client: AsyncClient):
    """Build clients whose TCP connection comes from a given address (`client` wires up the database)."""

    def build(peer: str = PEER) -> AsyncClient:
        transport = ASGITransport(app=app, client=(peer, 50000))
        return AsyncClient(transport=transport, base_url="http://test")

    return build


@pytest.fixture
def rate_limiting(client: AsyncClient):
    """Turn the limiter back on; the `client` fixture switches it off."""
    limiter = app.state.limiter
    limiter.enabled = True
    limiter.reset()
    yield
    limiter.reset()
    limiter.enabled = False


async def _submit_ticket(http: AsyncClient, session: AsyncSession, forwarded_for: str) -> SupportTicket:
    response = await http.post(
        "/api/v1/support/tickets", json=TICKET, headers={"X-Forwarded-For": forwarded_for}
    )
    assert response.status_code == 201
    result = await session.execute(
        select(SupportTicket).where(SupportTicket.id == response.json()["ticket_id"])
    )
    return result.scalar_one()


async def test_rate_limit_holds_when_the_header_changes_every_request(from_peer, rate_limiting) -> None:
    """The ticket endpoint allows 10 requests a minute."""
    async with from_peer() as http:
        statuses = [
            (
                await http.post(
                    "/api/v1/support/tickets",
                    json=TICKET,
                    headers={"X-Forwarded-For": f"198.51.100.{i}"},
                )
            ).status_code
            for i in range(21)
        ]

    assert 429 in statuses


async def test_free_trial_stays_one_per_ip(from_peer, test_session: AsyncSession) -> None:
    statuses = []
    async with from_peer() as http:
        for name, forwarded_for in (("first", "198.51.100.1"), ("second", "198.51.100.2")):
            user = await create_user(test_session, name)
            response = await http.post(
                "/api/v1/licenses/developer-trial",
                json={"accepted_terms": True},
                headers={**auth_headers(user), "X-Forwarded-For": forwarded_for},
            )
            statuses.append(response.status_code)

    assert statuses == [200, 403]


async def test_support_ticket_records_the_real_peer(from_peer, test_session: AsyncSession) -> None:
    async with from_peer() as http:
        ticket = await _submit_ticket(http, test_session, FORGED)

    assert ticket.ip_address == PEER


async def test_extension_download_audits_the_real_peer(
    from_peer, test_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    user = await create_user(test_session, "downloader")
    test_session.add(
        License(
            license_key=License.generate_license_key(),
            product_tier="browser",
            status="active",
            username=user.username,
        )
    )
    await test_session.commit()
    events: list[dict] = []
    monkeypatch.setattr(licenses_route, "record_audit_event", lambda _event, context: events.append(context))

    async with from_peer() as http:
        response = await http.get(
            "/api/v1/licenses/download-extension",
            headers={**auth_headers(user), "X-Forwarded-For": FORGED},
        )

    assert response.status_code == 200
    assert [event["ip_address"] for event in events] == [PEER]


async def test_configured_proxy_reports_the_real_client(
    from_peer, test_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Behind a trusted proxy the address it appended wins over anything the client put in front."""
    monkeypatch.setattr(settings, "trusted_proxies", PEER)

    async with from_peer(PEER) as http:
        ticket = await _submit_ticket(http, test_session, f"{FORGED}, 203.0.113.7")

    assert ticket.ip_address == "203.0.113.7"
