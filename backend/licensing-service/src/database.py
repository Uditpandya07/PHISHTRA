"""Async SQLAlchemy engine and session management."""

from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from src.config import settings

engine = create_async_engine(
    settings.database_url,
    echo=False,
    pool_size=5,
    max_overflow=10,
)

async_session_factory = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


class Base(DeclarativeBase):
    """Base class for all ORM models."""
    pass


async def get_session() -> AsyncSession:  # type: ignore[misc]
    """Dependency provider for an async database session."""
    async with async_session_factory() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()


async def init_db() -> None:
    """Create all tables and safely migrate missing columns on SQLite."""
    from sqlalchemy import text

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        if engine.dialect.name == "sqlite":
            res = await conn.execute(text("PRAGMA table_info(users)"))
            existing_cols = {row[1] for row in res.fetchall()}
            migrations = {
                "email": "VARCHAR(256)",
                "full_name": "VARCHAR(128)",
                "phone": "VARCHAR(32)",
                "organization": "VARCHAR(128)",
                "country": "VARCHAR(64)",
                "security_question": "VARCHAR(256)",
                "security_answer_hash": "VARCHAR(256)",
                "is_verified": "BOOLEAN NOT NULL DEFAULT 0",
                "accepted_terms": "BOOLEAN NOT NULL DEFAULT 1",
                "updated_at": "DATETIME",
            }
            for col_name, col_type in migrations.items():
                if col_name not in existing_cols:
                    await conn.execute(text(f"ALTER TABLE users ADD COLUMN {col_name} {col_type}"))
            await conn.execute(text("UPDATE users SET email = username WHERE email IS NULL"))

            lic_res = await conn.execute(text("PRAGMA table_info(licenses)"))
            lic_cols = {row[1] for row in lic_res.fetchall()}
            if "plan_tier" not in lic_cols:
                await conn.execute(text("ALTER TABLE licenses ADD COLUMN plan_tier VARCHAR(32) NOT NULL DEFAULT 'developer_trial'"))
            if "max_devices" not in lic_cols:
                await conn.execute(text("ALTER TABLE licenses ADD COLUMN max_devices INTEGER NOT NULL DEFAULT 1"))
