"""Trial business logic: start and validate server-side trials.

This module provides server-side trial enforcement using signed JWT tokens.
Previously, trial state was stored purely in chrome.storage.local (browser
extension), which a savvy user could clear or modify to reset the trial.
This service provides authoritative server-side trial tracking.

Privacy invariant:
  - Only hashed device fingerprints are processed — never raw hardware IDs.
  - No scanned URLs, browsing history, or user messages ever reach this service.
  - Trial tokens encode only: device_fingerprint_hash, trial_start, trial_end.
"""

from __future__ import annotations

import hashlib
import logging
from datetime import datetime, timedelta, timezone

import jwt
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.config import settings
from src.models import Trial
from src.schemas import (
    TrialStartRequest,
    TrialStartResponse,
    TrialValidateRequest,
    TrialValidateResponse,
)

logger = logging.getLogger(__name__)


# ── Constants ──────────────────────────────────────────────────────────────

TRIAL_EXPIRY_DAYS: int = 30
"""Default trial duration in days."""

JWT_ALGORITHM: str = "HS256"
"""Algorithm used for signing trial JWT tokens."""

JWT_TRIAL_EXPIRY_DELTA: timedelta = timedelta(hours=1)
"""Short-lived JWT expiry for trial tokens (1 hour — re-validate on each check)."""


# ── Helpers ────────────────────────────────────────────────────────────────


def _hash_fingerprint(raw: str) -> str:
    """Hash a device fingerprint using SHA-256.

    Raw hardware identifiers are never stored — only the hash is persisted.
    """
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _utcnow() -> datetime:
    """Return the current UTC time as a naive datetime.

    SQLite does not preserve timezone info, so we store all datetime values
    as naive UTC to avoid offset-naive vs offset-aware comparison errors.
    """
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _ensure_utc(dt: datetime | None) -> datetime | None:
    """Strip timezone info from a datetime, converting to UTC first if needed."""
    if dt is None:
        return None
    if dt.tzinfo is not None:
        return dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


# ── JWT token helpers ──────────────────────────────────────────────────────


def _encode_trial_token(
    device_fingerprint_hash: str,
    trial_start: datetime,
    trial_end: datetime,
) -> str:
    """Create a signed JWT token encoding trial state.

    The token payload contains:
      - ``device_fingerprint_hash``: SHA-256 hash of the device fingerprint.
      - ``trial_start``: ISO-8601 timestamp of when the trial started.
      - ``trial_end``: ISO-8601 timestamp of when the trial expires.
      - ``iat``: Issued-at timestamp (standard JWT claim).
      - ``exp``: Expiration timestamp (standard JWT claim — short-lived).

    The token is signed with ``settings.secret_key`` using HS256.
    """
    now = _utcnow()
    payload = {
        "device_fingerprint_hash": device_fingerprint_hash,
        "trial_start": trial_start.isoformat(),
        "trial_end": trial_end.isoformat(),
        "iat": now,
        "exp": now + JWT_TRIAL_EXPIRY_DELTA,
    }
    return jwt.encode(payload, settings.secret_key, algorithm=JWT_ALGORITHM)


def _decode_trial_token(token: str) -> dict | None:
    """Decode and verify a signed trial JWT token.

    Returns the payload dict on success, or ``None`` if the token is invalid,
    expired, or tampered with.
    """
    try:
        payload = jwt.decode(
            token,
            settings.secret_key,
            algorithms=[JWT_ALGORITHM],
            options={"require": ["device_fingerprint_hash", "trial_start", "trial_end", "exp"]},
        )
        return payload
    except jwt.ExpiredSignatureError:
        logger.warning("Trial token validation failed: token expired")
        return None
    except jwt.InvalidTokenError as exc:
        logger.warning("Trial token validation failed: %s", exc)
        return None


# ── Start trial ────────────────────────────────────────────────────────────


async def start_trial(
    req: TrialStartRequest,
    session: AsyncSession,
) -> TrialStartResponse:
    """Start a server-side trial for the given device fingerprint.

    Flow:
      1. Hash the device fingerprint.
      2. Check if a trial already exists for this fingerprint.
         - If yes and still active: return a new token for the existing trial.
         - If yes and expired: return expired state (no second trial).
         - If no: create a new trial record and return a signed token.

    Returns a signed JWT token that the client can present for validation.
    """
    fingerprint_hash = _hash_fingerprint(req.device_fingerprint)

    # Check for existing trial
    result = await session.execute(
        select(Trial).where(
            Trial.device_fingerprint_hash == fingerprint_hash
        ).order_by(Trial.created_at.desc()).limit(1)
    )
    existing_trial: Trial | None = result.scalar_one_or_none()

    if existing_trial is not None:
        # Trial already exists for this device
        if not existing_trial.is_expired():
            # Trial still active — return a new token for the existing trial
            trial_end = _ensure_utc(existing_trial.trial_end_date)
            days_remaining = existing_trial.days_remaining()
            token = _encode_trial_token(
                fingerprint_hash,
                existing_trial.trial_start_date,
                existing_trial.trial_end_date,
            )
            logger.info(
                "Trial resumed for device %s... (days_remaining=%d)",
                fingerprint_hash[:8],
                days_remaining,
            )
            return TrialStartResponse(
                trial_token=token,
                expires_at=trial_end if trial_end else _utcnow(),
                days_remaining=days_remaining,
                message="Trial already active — resumed existing trial",
            )
        else:
            # Trial has expired — no second trial
            logger.info(
                "Trial already expired for device %s... — rejecting new trial",
                fingerprint_hash[:8],
            )
            return TrialStartResponse(
                trial_token="",
                expires_at=_utcnow(),
                days_remaining=0,
                message="Trial has already expired for this device",
            )

    # No existing trial — create a new one
    trial_start = _utcnow()
    trial_end = Trial.compute_trial_end(trial_start, TRIAL_EXPIRY_DAYS)

    trial = Trial(
        device_fingerprint_hash=fingerprint_hash,
        trial_start_date=trial_start,
        trial_end_date=trial_end,
    )
    session.add(trial)
    await session.flush()

    token = _encode_trial_token(fingerprint_hash, trial_start, trial_end)
    logger.info(
        "Trial started for device %s... (expires=%s)",
        fingerprint_hash[:8],
        trial_end.isoformat(),
    )

    return TrialStartResponse(
        trial_token=token,
        expires_at=trial_end,
        days_remaining=TRIAL_EXPIRY_DAYS,
        message="Trial started successfully",
    )


# ── Validate trial ─────────────────────────────────────────────────────────


async def validate_trial(
    req: TrialValidateRequest,
    session: AsyncSession,
) -> TrialValidateResponse:
    """Validate a trial token against the server-side trial record.

    Flow:
      1. Decode and verify the JWT token signature.
      2. Hash the provided device fingerprint and compare with token claim.
      3. Look up the server-side trial record for this fingerprint.
      4. Check if the trial has expired.
      5. Return validation result with days remaining.

    This provides tamper-resistant trial enforcement: even if a user modifies
    their local storage, the server will reject an invalid or expired token.
    """
    # Step 1: Decode and verify JWT
    payload = _decode_trial_token(req.trial_token)
    if payload is None:
        return TrialValidateResponse(
            valid=False,
            days_remaining=0,
            state="trial_expired",
            message="Trial token is invalid or expired",
        )

    # Step 2: Verify device fingerprint matches token
    provided_hash = _hash_fingerprint(req.device_fingerprint)
    token_fingerprint_hash: str = payload.get("device_fingerprint_hash", "")

    if provided_hash != token_fingerprint_hash:
        logger.warning(
            "Trial validation failed: device fingerprint mismatch "
            "(token=%s..., provided=%s...)",
            token_fingerprint_hash[:8] if token_fingerprint_hash else "none",
            provided_hash[:8],
        )
        return TrialValidateResponse(
            valid=False,
            days_remaining=0,
            state="trial_expired",
            message="Device fingerprint mismatch — trial token is bound to another device",
        )

    # Step 3: Look up server-side trial record
    result = await session.execute(
        select(Trial).where(
            Trial.device_fingerprint_hash == provided_hash
        ).order_by(Trial.created_at.desc()).limit(1)
    )
    trial: Trial | None = result.scalar_one_or_none()

    if trial is None:
        # Token is valid but no server-side record — possible tampering
        logger.warning(
            "Trial validation failed: no server-side record for device %s...",
            provided_hash[:8],
        )
        return TrialValidateResponse(
            valid=False,
            days_remaining=0,
            state="trial_expired",
            message="No trial record found for this device",
        )

    # Step 4: Check expiry
    if trial.is_expired():
        logger.info(
            "Trial expired for device %s...",
            provided_hash[:8],
        )
        return TrialValidateResponse(
            valid=False,
            days_remaining=0,
            state="trial_expired",
            message="Trial has expired",
        )

    # Step 5: Trial is active
    days_remaining = trial.days_remaining()
    logger.info(
        "Trial validated for device %s... (days_remaining=%d)",
        provided_hash[:8],
        days_remaining,
    )

    return TrialValidateResponse(
        valid=True,
        days_remaining=days_remaining,
        state="trial_active",
        message=f"Trial active — {days_remaining} days remaining",
    )

async def list_trials(
    session: AsyncSession, skip: int = 0, limit: int = 100
) -> list[dict]:
    """List trials for admin dashboard."""
    result = await session.execute(
        select(Trial).order_by(Trial.created_at.desc()).offset(skip).limit(limit)
    )
    trials = result.scalars().all()
    
    responses = []
    for t in trials:
        responses.append({
            "id": t.id,
            "device_fingerprint_hash": t.device_fingerprint_hash,
            "trial_start_date": t.trial_start_date,
            "trial_end_date": t.trial_end_date,
            "created_at": t.created_at,
            "is_expired": t.is_expired(),
            "days_remaining": t.days_remaining()
        })
    return responses
