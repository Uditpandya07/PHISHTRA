"""SQLAlchemy ORM models for the licensing service.

Privacy invariant: only license metadata is stored.
No scanned URLs, browsing history, or user messages ever reach this database.
Device fingerprints are stored as hashed values — never raw hardware identifiers.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import DateTime, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from src.database import Base


def _utcnow() -> datetime:
    """Return the current UTC time as a naive datetime.

    SQLite does not preserve timezone info, so we store all datetime values
    as naive UTC to avoid ``offset-naive vs offset-aware`` comparison errors.
    All datetime values in this model are semantically UTC.
    """
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _ensure_utc(dt: datetime | None) -> datetime | None:
    """Strip timezone info from a datetime, converting to UTC first if needed.

    This ensures safe comparisons with naive UTC datetimes stored in SQLite.
    """
    if dt is None:
        return None
    if dt.tzinfo is not None:
        return dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


class License(Base):
    """Represents a product license purchased by a user.

    Columns:
        license_key: Cryptographically random UUID — primary identifier.
        product_tier: Which product this license unlocks.
        status: Current lifecycle state.
        device_fingerprint_hash: Hashed device identifier (never raw serials).
        device_name: Human-readable label for the activated device.
        activation_date: When the license was first activated.
        expiry_date: 30 days after activation.
        regeneration_count: How many times the key has been regenerated.
        regeneration_limit: Max allowed regenerations (default 3).
        payment_txn_id: Payment gateway transaction reference.

    Note on timezone handling:
        All datetime fields are stored as naive UTC timestamps because SQLite
        does not preserve timezone information. The ``_utcnow()`` helper is used
        to generate values, and ``_ensure_utc()`` normalises values on read.
    """

    __tablename__ = "licenses"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    license_key: Mapped[str] = mapped_column(
        String(36), unique=True, nullable=False, index=True
    )
    product_tier: Mapped[str] = mapped_column(String(32), nullable=False)
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="active", index=True
    )
    device_fingerprint_hash: Mapped[str | None] = mapped_column(
        String(256), nullable=True
    )
    device_name: Mapped[str | None] = mapped_column(String(256), nullable=True)
    activation_date: Mapped[datetime | None] = mapped_column(
        DateTime(), nullable=True
    )
    expiry_date: Mapped[datetime | None] = mapped_column(
        DateTime(), nullable=True
    )
    regeneration_count: Mapped[int] = mapped_column(Integer, default=0)
    regeneration_limit: Mapped[int] = mapped_column(Integer, default=3)
    payment_txn_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(), server_default=func.now(), onupdate=func.now()
    )

    def __repr__(self) -> str:
        return f"<License(key={self.license_key}, tier={self.product_tier}, status={self.status})>"

    def is_expired(self) -> bool:
        """Return True if the licence has passed its expiry date."""
        expiry = _ensure_utc(self.expiry_date)
        if expiry is None:
            return False
        return _utcnow() > expiry

    def days_remaining(self) -> int:
        """Return whole days remaining before expiry. 0 if expired or not activated."""
        expiry = _ensure_utc(self.expiry_date)
        if expiry is None:
            return 0
        remaining = (expiry - _utcnow()).days
        return max(remaining, 0)


    def can_regenerate(self) -> bool:
        """Return True if the regeneration limit has not been reached."""
        return self.regeneration_count < self.regeneration_limit

    @staticmethod
    def generate_license_key() -> str:
        """Generate a new cryptographically random UUID license key."""
        return str(uuid.uuid4())

    @staticmethod
    def compute_expiry(days: int = 30) -> datetime:
        """Return the expiry datetime computed as now + days.

        Returns a naive UTC datetime for SQLite compatibility.
        """
        return (datetime.now(timezone.utc) + timedelta(days=days)).replace(tzinfo=None)
