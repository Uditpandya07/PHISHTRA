"""One-time codes reach their owner by email only."""

from __future__ import annotations

import re
import smtplib

import pytest
import pytest_asyncio
from httpx import AsyncClient, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.config import settings
from src.models import OtpChallenge, User

from .conftest import create_user

pytestmark = [pytest.mark.asyncio, pytest.mark.usefixtures("clears_database")]

NEW_PASSWORD = "Recovered#2026"


class FakeMailServer:
    """Stands in for smtplib.SMTP and keeps what it is asked to send."""

    sent: list[str] = []
    broken = False

    def __init__(self, *args, **kwargs) -> None:
        if self.broken:
            raise smtplib.SMTPServerDisconnected("connection refused")

    def __enter__(self) -> FakeMailServer:
        return self

    def __exit__(self, *args) -> None:
        pass

    def ehlo(self) -> None:
        pass

    def has_extn(self, name: str) -> bool:
        return False

    def send_message(self, message) -> None:
        self.sent.append(message.get_body(("plain",)).get_content())


@pytest.fixture
def mail_server(monkeypatch: pytest.MonkeyPatch) -> type[FakeMailServer]:
    monkeypatch.setattr(FakeMailServer, "sent", [])
    monkeypatch.setattr(smtplib, "SMTP", FakeMailServer)
    monkeypatch.setenv("PG_LICENSING_SMTP_HOST", "mail.example")
    monkeypatch.setenv("PG_LICENSING_SMTP_PORT", "587")
    return FakeMailServer


@pytest.fixture
def no_mail_server(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("PG_LICENSING_SMTP_HOST", raising=False)
    monkeypatch.delenv("SMTP_HOST", raising=False)


@pytest_asyncio.fixture
async def user(test_session: AsyncSession) -> User:
    return await create_user(test_session, "owner")


async def _request_code(client: AsyncClient, email: str, purpose: str) -> Response:
    captcha = (await client.get("/api/v1/users/captcha")).json()
    return await client.post(
        "/api/v1/users/otp/send",
        json={
            "email": email,
            "purpose": purpose,
            "captcha_id": captcha["challenge_id"],
            "captcha_answer": "".join(re.findall(r">([A-Z0-9])</text>", captcha["svg"])),
        },
    )


async def _reset_password(client: AsyncClient, email: str, code: str) -> Response:
    return await client.post(
        "/api/v1/users/forgot-password/reset",
        json={
            "email": email,
            "otp_code": code,
            "new_password": NEW_PASSWORD,
            "confirm_password": NEW_PASSWORD,
        },
    )


# ── Delivery ────────────────────────────────────────────────────────────────


@pytest.mark.parametrize("purpose", ["register", "reset_password", "delete_account"])
@pytest.mark.parametrize("problem", ["not configured", "failing"])
async def test_unsent_code_is_never_returned(
    client: AsyncClient,
    test_session: AsyncSession,
    user: User,
    request: pytest.FixtureRequest,
    monkeypatch: pytest.MonkeyPatch,
    problem: str,
    purpose: str,
) -> None:
    if problem == "failing":
        monkeypatch.setattr(request.getfixturevalue("mail_server"), "broken", True)
    else:
        request.getfixturevalue("no_mail_server")
    monkeypatch.setattr(settings, "environment", "production")
    email = "newcomer@phishtra-test.com" if purpose == "register" else user.email

    response = await _request_code(client, email, purpose)

    assert response.status_code == 503
    assert list(response.json()) == ["detail"]
    assert not re.search(r"\d{6}", response.text)
    challenge = (await test_session.execute(select(OtpChallenge))).scalar_one()
    assert challenge.consumed, "a code nobody received must not stay valid"


async def test_emailed_code_resets_the_password(
    client: AsyncClient,
    user: User,
    mail_server: type[FakeMailServer],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "environment", "production")

    response = await _request_code(client, user.email, "reset_password")

    assert response.status_code == 200
    assert "dev_otp_preview" not in response.json()
    code = re.search(r"\b\d{6}\b", mail_server.sent[0]).group()
    assert code not in response.text
    assert (await _reset_password(client, user.email, code)).status_code == 200


async def test_development_still_shows_the_code(
    client: AsyncClient, user: User, no_mail_server: None
) -> None:
    response = await _request_code(client, user.email, "reset_password")

    assert response.status_code == 200
    assert re.fullmatch(r"\d{6}", response.json()["dev_otp_preview"])
