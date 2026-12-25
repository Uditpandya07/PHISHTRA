"""Nobody can keep guessing a customer's password."""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
from datetime import timedelta
from itertools import count

import pytest
import pytest_asyncio
from httpx import AsyncClient, Response
from limits import parse
from sqlalchemy.ext.asyncio import AsyncSession

from src import rate_limit
from src.models import OtpChallenge, User
from src.routes.users import _hash_code, _utcnow, hash_password

from .conftest import create_user

pytestmark = [
    pytest.mark.asyncio,
    pytest.mark.usefixtures("clears_database", "rate_limiting"),
]

CUSTOMER = "customer@phishtra-test.com"
PASSWORD = "Correct#2026"
NEW_PASSWORD = "Recovered#2026"

SignIn = Callable[[str, str], Awaitable[int]]


@pytest_asyncio.fixture(autouse=True)
async def customer(test_session: AsyncSession) -> User:
    user = await create_user(test_session, "customer")
    user.password_hash = hash_password(PASSWORD)
    await test_session.commit()
    return user


@pytest.fixture(autouse=True)
def three_guesses_per_account(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(rate_limit, "ACCOUNT_SIGN_IN_LIMIT", parse("3/hour"))


@pytest.fixture
def sign_in(from_peer) -> SignIn:
    """Sign in from a new address every time, which leaves only the limit per account."""
    numbers = count(1)

    async def sign_in(username: str, password: str) -> int:
        async with from_peer(f"192.0.2.{next(numbers)}") as http:
            return (await _post_sign_in(http, username, password)).status_code

    return sign_in


async def _post_sign_in(http: AsyncClient, username: str, password: str) -> Response:
    return await http.post(
        "/api/v1/users/login", json={"username": username, "password": password}
    )


async def test_one_address_cannot_try_account_after_account(client: AsyncClient) -> None:
    guesses = [
        await _post_sign_in(client, f"customer{n}@phishtra-test.com", "wrong") for n in range(5)
    ]
    assert {guess.status_code for guess in guesses} == {401}

    assert (await _post_sign_in(client, CUSTOMER, PASSWORD)).status_code == 429


@pytest.mark.parametrize("username", [CUSTOMER, "nobody@phishtra-test.com"])
async def test_many_addresses_cannot_try_one_account(sign_in: SignIn, username: str) -> None:
    """The answers must not tell whether the account exists either."""
    assert [await sign_in(username, "wrong") for _ in range(4)] == [401, 401, 401, 429]

    assert await sign_in(username.upper(), PASSWORD) == 429


async def test_parallel_guesses_are_all_counted(sign_in: SignIn, real_sessions: None) -> None:
    guesses = await asyncio.gather(*(sign_in(CUSTOMER, "wrong") for _ in range(12)))

    assert sorted(guesses) == [401] * 3 + [429] * 9


async def test_signing_in_clears_the_count(sign_in: SignIn) -> None:
    for _ in range(2):
        assert [await sign_in(CUSTOMER, "typo") for _ in range(2)] == [401, 401]
        assert await sign_in(CUSTOMER, PASSWORD) == 200


async def test_mistyped_captcha_is_not_a_guess(from_peer, sign_in: SignIn) -> None:
    for n in range(3):
        async with from_peer(f"198.51.100.{n}") as http:
            refused = await http.post(
                "/api/v1/users/login",
                json={
                    "username": CUSTOMER,
                    "password": PASSWORD,
                    "captcha_id": "unknown",
                    "captcha_answer": "typo",
                },
            )
        assert refused.status_code == 400

    assert [await sign_in(CUSTOMER, "typo") for _ in range(2)] == [401, 401]
    assert await sign_in(CUSTOMER, PASSWORD) == 200


async def test_locked_out_owner_can_reset_the_password(
    client: AsyncClient, test_session: AsyncSession, sign_in: SignIn
) -> None:
    for _ in range(3):
        await sign_in(CUSTOMER, "wrong")
    assert await sign_in(CUSTOMER, PASSWORD) == 429

    test_session.add(
        OtpChallenge(
            email=CUSTOMER,
            purpose="reset_password",
            code_hash=f"salt${_hash_code('123456', 'salt')}",
            expires_at=_utcnow() + timedelta(minutes=10),
        )
    )
    await test_session.commit()
    reset = await client.post(
        "/api/v1/users/forgot-password/reset",
        json={
            "email": CUSTOMER,
            "otp_code": "123456",
            "new_password": NEW_PASSWORD,
            "confirm_password": NEW_PASSWORD,
        },
    )
    assert reset.status_code == 200

    assert await sign_in(CUSTOMER, NEW_PASSWORD) == 200


async def test_endless_username_is_refused(client: AsyncClient) -> None:
    """The limiter remembers names for an hour, so they must not be able to fill the memory."""
    assert (await _post_sign_in(client, "x" * 257, "wrong")).status_code == 422
