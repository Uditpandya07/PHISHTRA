"""Shared test fixtures and configuration for the licensing service tests."""

from __future__ import annotations

import asyncio
import os
from typing import AsyncGenerator

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.pool import NullPool

# Must be set before src.config is imported; it refuses placeholder secrets otherwise.
os.environ.setdefault("PG_LICENSING_ENVIRONMENT", "development")

from src import database
from src.config import settings
from src.database import Base, get_session
from src.main import app
from src.models import User
from src.routes.users import _create_user_jwt

# Use an in-memory SQLite database for tests
TEST_DATABASE_URL = "sqlite+aiosqlite:///./test_licensing.db"


# ── Test helpers ────────────────────────────────────────────────────────────

ADMIN_KEY = settings.admin_api_key

ADMIN_HEADERS: dict[str, str] = {
    "X-Admin-Key": ADMIN_KEY,
}


async def create_user(session: AsyncSession, name: str) -> User:
    """Create a customer account whose username is its email, as sign-up does."""
    email = f"{name}@phishtra-test.com"
    user = User(username=email, email=email, full_name=name.title(), password_hash="unused")
    session.add(user)
    await session.commit()
    return user


def auth_headers(user: User) -> dict[str, str]:
    """Return the headers of a request made by a signed-in customer."""
    return {"Authorization": f"Bearer {_create_user_jwt(user)}"}


# ── Fixtures ────────────────────────────────────────────────────────────────


@pytest.fixture(scope="session")
def event_loop():
    """Create a single event loop for the entire test session."""
    loop = asyncio.new_event_loop()
    yield loop
    loop.close()


@pytest_asyncio.fixture(scope="session")
async def test_engine():
    """Create a test database engine with in-memory SQLite."""
    engine = create_async_engine(TEST_DATABASE_URL, echo=False)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield engine
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    await engine.dispose()


@pytest_asyncio.fixture
async def test_session(test_engine) -> AsyncGenerator[AsyncSession, None]:
    """Provide a clean database session per test."""
    session_factory = async_sessionmaker(
        test_engine, class_=AsyncSession, expire_on_commit=False
    )
    async with session_factory() as session:
        yield session


@pytest_asyncio.fixture
async def clears_database(test_engine) -> AsyncGenerator[None, None]:
    """For tests that commit rows: every test shares one database, so empty it afterwards."""
    yield
    async with test_engine.begin() as conn:
        for table in reversed(Base.metadata.sorted_tables):
            await conn.execute(table.delete())


@pytest_asyncio.fixture
async def owner(test_session: AsyncSession) -> User:
    return await create_user(test_session, "owner")


@pytest_asyncio.fixture
async def stranger(test_session: AsyncSession) -> User:
    return await create_user(test_session, "stranger")


@pytest_asyncio.fixture
async def client(test_session: AsyncSession) -> AsyncGenerator[AsyncClient, None]:
    """Provide an HTTP test client with the test database session injected."""

    async def override_get_session():
        yield test_session

    # Disable rate limiting for tests
    if hasattr(app.state, "limiter"):
        app.state.limiter.enabled = False

    app.dependency_overrides[get_session] = override_get_session

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac

    app.dependency_overrides.clear()


@pytest.fixture
def from_peer(client: AsyncClient):
    """Build clients whose TCP connection comes from a given address (`client` wires up the database)."""

    def build(peer: str) -> AsyncClient:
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


@pytest_asyncio.fixture
async def real_sessions(
    client: AsyncClient, test_engine: AsyncEngine, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Give every request its own session, rolled back on errors, as on a real server."""
    engine = create_async_engine(test_engine.url, poolclass=NullPool)
    monkeypatch.setattr(
        database, "async_session_factory", async_sessionmaker(engine, expire_on_commit=False)
    )
    del app.dependency_overrides[database.get_session]
