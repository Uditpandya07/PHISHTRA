"""SQLAlchemy ORM models for the licensing service.

Privacy invariant: only license metadata is stored.
No scanned URLs, browsing history, or user messages ever reach this database.
Device fingerprints are stored as hashed values — never raw hardware identifiers.
"""

from __future__ import annotations

import math
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import Boolean, DateTime, Integer, String, func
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


def days_until(end: datetime | None) -> int:
    """Return the days left until a UTC time, 0 if it has passed or is not set.

    A day that has begun counts as a whole one. The apps lock the scanner at 0, so 0 must
    not appear before the time is up.
    """
    if end is None:
        return 0
    return max(math.ceil((_ensure_utc(end) - _utcnow()) / timedelta(days=1)), 0)


class License(Base):
    """Represents a product license purchased by a user.

    Columns:
        license_key: Cryptographically random UUID — primary identifier.
        product_tier: Which product this license unlocks.
        status: Current lifecycle state.
        device_fingerprint_hash: Hashed device identifier (never raw serials).
        device_name: Human-readable label for the activated device.
        activation_date: When the license was first activated.
        expiry_date: End of the paid period plus some grace for licenses bought through
            Stripe, otherwise 30 days after activation.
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
    plan_tier: Mapped[str] = mapped_column(String(32), nullable=False, default="developer_trial")
    max_devices: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="active", index=True
    )
    device_fingerprint_hash: Mapped[str | None] = mapped_column(
        String(256), nullable=True
    )
    device_name: Mapped[str | None] = mapped_column(String(256), nullable=True)
    username: Mapped[str | None] = mapped_column(
        String(128), nullable=True, index=True,
        comment="Owner of the license"
    )
    activation_date: Mapped[datetime | None] = mapped_column(
        DateTime(), nullable=True
    )
    expiry_date: Mapped[datetime | None] = mapped_column(
        DateTime(), nullable=True
    )
    regeneration_count: Mapped[int] = mapped_column(Integer, default=0)
    regeneration_limit: Mapped[int] = mapped_column(Integer, default=3)
    payment_txn_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
    notes: Mapped[str | None] = mapped_column(
        String(1024), nullable=True,
        comment="Free-text notes for tester info, admin comments, etc. "
                "MUST NOT contain scanned URLs, browsing history, or user messages.",
    )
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
        """Return the days remaining before expiry. 0 if expired or not activated."""
        return days_until(self.expiry_date)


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


class User(Base):
    """Registered end-user accounts for the web portal."""
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(String(128), unique=True, nullable=False, index=True)
    email: Mapped[str | None] = mapped_column(String(256), unique=True, nullable=True, index=True)
    full_name: Mapped[str | None] = mapped_column(String(128), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(32), nullable=True)
    organization: Mapped[str | None] = mapped_column(String(128), nullable=True)
    country: Mapped[str | None] = mapped_column(String(64), nullable=True)
    security_question: Mapped[str | None] = mapped_column(String(256), nullable=True)
    security_answer_hash: Mapped[str | None] = mapped_column(String(256), nullable=True)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    accepted_terms: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(256), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(), default=_utcnow, onupdate=_utcnow)


class ProcessedPayment(Base):
    """A payment that has its license. Stripe can report the same payment more than once.

    Renewals name only the subscription; this leads them to the license, which has the ``txn_id``.
    """
    __tablename__ = "processed_payments"

    txn_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    subscription_id: Mapped[str | None] = mapped_column(String(128), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(), default=_utcnow)


class OtpChallenge(Base):
    """One-time 6-digit verification challenges for registration, password reset, and account deletion."""
    __tablename__ = "otp_challenges"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(String(256), nullable=False, index=True)
    purpose: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    code_hash: Mapped[str] = mapped_column(String(256), nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    consumed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(), default=_utcnow)


class CaptchaChallenge(Base):
    """Self-hosted SVG CAPTCHA challenges with short TTL and single-use consumption."""
    __tablename__ = "captcha_challenges"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    challenge_id: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    answer_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    consumed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(), default=_utcnow)


class AuditLog(Base):
    """Admin audit logs for tracking sensitive operations."""
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    admin_user: Mapped[str] = mapped_column(String(64), nullable=False)
    action: Mapped[str] = mapped_column(String(128), nullable=False)
    details: Mapped[str | None] = mapped_column(String(1024), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(), default=_utcnow)


class CustomRule(Base):
    """User-defined custom rules for domains (allow or block)."""
    __tablename__ = "custom_rules"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    domain: Mapped[str] = mapped_column(String(256), nullable=False)
    action: Mapped[str] = mapped_column(String(32), nullable=False)  # "allow" or "block"
    created_at: Mapped[datetime] = mapped_column(DateTime(), default=_utcnow)


class Trial(Base):
    """Tracks a 30-day free trial server-side for tamper-resistant enforcement.

    Previously, trial state was stored purely in chrome.storage.local (browser
    extension), which a savvy user could clear or modify to reset the trial.
    This model provides server-side trial tracking so that the licensing service
    can authoritatively answer "has this device already used its free trial?"

    Privacy invariant:
        - Only hashed device fingerprints are stored — never raw hardware IDs.
        - The device_fingerprint_hash is a SHA-256 hash of an opaque,
          app-scoped UUID v4, not a raw hardware identifier.
        - No scanned URLs, browsing history, or user messages are stored.

    Columns:
        device_fingerprint_hash: SHA-256 hash of the device fingerprint.
        trial_start_date: When the trial was first started on this device.
        trial_end_date: 30 days after trial_start_date.
    """

    __tablename__ = "trials"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    device_fingerprint_hash: Mapped[str] = mapped_column(
        String(64), nullable=False, index=True
    )
    trial_start_date: Mapped[datetime] = mapped_column(
        DateTime(), nullable=False, default=_utcnow
    )
    trial_end_date: Mapped[datetime] = mapped_column(
        DateTime(), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(), server_default=func.now(), onupdate=func.now()
    )

    def __repr__(self) -> str:
        return (
            f"<Trial(id={self.id}, fingerprint={self.device_fingerprint_hash[:8]}..., "
            f"start={self.trial_start_date}, end={self.trial_end_date})>"
        )

    def is_expired(self) -> bool:
        """Return True if the trial has passed its end date."""
        return _utcnow() > _ensure_utc(self.trial_end_date)

    def days_remaining(self) -> int:
        """Return the days remaining before trial expiry. 0 if expired."""
        return days_until(self.trial_end_date)

    @staticmethod
    def compute_trial_end(start: datetime | None = None, days: int = 30) -> datetime:
        """Return the trial end datetime computed as start + days.

        Defaults to 30 days from now if no start date is provided.
        Returns a naive UTC datetime for SQLite compatibility.
        """
        base = start if start is not None else _utcnow()
        return base + timedelta(days=days)


class TelemetryEvent(Base):
    """Aggregate-only client telemetry.
    Privacy invariant: NO URLs, domains, IP addresses or geolocation are stored.
    Only coarse platform/severity counters and performance numbers.
    """
    __tablename__ = "telemetry_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    platform: Mapped[str] = mapped_column(String(32), nullable=False)
    event_type: Mapped[str] = mapped_column(String(32), nullable=False)
    severity: Mapped[str | None] = mapped_column(String(32), nullable=True)
    latency_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    ram_use_mb: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(), default=_utcnow)


class DeveloperTrialClaim(Base):
    """Tracks 7-day developer extension free-trial claims by user and IP address.

    Prevents a single device / IP from claiming multiple free trials using
    different email addresses.
    """

    __tablename__ = "developer_trial_claims"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    ip_address: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    user_agent_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    license_key: Mapped[str] = mapped_column(String(36), nullable=False, unique=True, index=True)
    accepted_fair_use_terms: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(), default=_utcnow)


class SupportTicket(Base):
    """User complaints, support inquiries, and admin email replies."""

    __tablename__ = "support_tickets"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    email: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    category: Mapped[str] = mapped_column(String(64), nullable=False, default="general")
    subject: Mapped[str] = mapped_column(String(200), nullable=False)
    license_key: Mapped[str | None] = mapped_column(String(64), nullable=True)
    message: Mapped[str] = mapped_column(String(4000), nullable=False)
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="open", index=True)
    admin_reply: Mapped[str | None] = mapped_column(String(4000), nullable=True)
    replied_by: Mapped[str | None] = mapped_column(String(128), nullable=True)
    replied_at: Mapped[datetime | None] = mapped_column(DateTime(), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(), default=_utcnow)


class LicenseDevice(Base):
    """Tracks individual bound devices for multi-device plan tiers (up to License.max_devices)."""

    __tablename__ = "license_devices"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    license_id: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    device_fingerprint_hash: Mapped[str] = mapped_column(String(256), nullable=False, index=True)
    device_name: Mapped[str | None] = mapped_column(String(256), nullable=True)
    activated_at: Mapped[datetime] = mapped_column(DateTime(), default=_utcnow)
