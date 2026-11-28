"""License business logic: generate, validate, activate, regenerate, revoke.

Privacy invariant:
  - Only license metadata is processed (license keys, hashed device fingerprints,
    activation timestamps, payment references).
  - No scanned URLs, browsing history, or user messages ever reach this service.
  - Device fingerprints are hashed before storage — never raw hardware IDs.
"""

from __future__ import annotations

import hashlib
import logging
from datetime import datetime, timezone

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from src.config import settings
from src.models import License, User
from src.schemas import (
    ActivateLicenseRequest,
    ActivateLicenseResponse,
    GenerateLicenseRequest,
    GenerateLicenseResponse,
    LicenseResponse,
    LicenseStatus,
    ProductTier,
    RegenerateLicenseRequest,
    RegenerateLicenseResponse,
    RevokeLicenseRequest,
    RevokeLicenseResponse,
    TrialState,
    UnbindLicenseRequest,
    UnbindLicenseResponse,
    ValidateLicenseRequest,
    ValidateLicenseResponse,
    compute_trial_state,
)

logger = logging.getLogger(__name__)


# ── Helpers ────────────────────────────────────────────────────────────────


def _hash_fingerprint(raw: str) -> str:
    """Hash a device fingerprint using SHA-256.

    Raw hardware identifiers are never stored — only the hash is persisted.
    """
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _license_to_response(lic: License) -> LicenseResponse:
    """Convert an ORM License to a public response schema."""
    return LicenseResponse(
        license_key=lic.license_key,
        product_tier=ProductTier(lic.product_tier),
        status=LicenseStatus(lic.status),
        device_fingerprint_hash=lic.device_fingerprint_hash,
        device_name=lic.device_name,
        activation_date=lic.activation_date,
        expiry_date=lic.expiry_date,
        days_remaining=lic.days_remaining(),
        regeneration_count=lic.regeneration_count,
        regeneration_limit=lic.regeneration_limit,
        notes=lic.notes,
        created_at=lic.created_at,
    )


# ── Generate ───────────────────────────────────────────────────────────────


async def generate_license(
    req: GenerateLicenseRequest,
    session: AsyncSession,
) -> GenerateLicenseResponse:
    """Generate a new license key.

    * If ``payment_txn_id`` is provided the key is created as 'active'.
    * Otherwise it is created as 'active' (payment integration stub).
    """
    license_key = License.generate_license_key()

    lic = License(
        license_key=license_key,
        product_tier=req.product_tier.value,
        status="active",
        payment_txn_id=req.payment_txn_id,
        notes=req.notes,
    )
    session.add(lic)
    await session.flush()
    logger.info("License generated: %s (tier=%s)", license_key, req.product_tier.value)

    return GenerateLicenseResponse(
        license_key=license_key,
        product_tier=req.product_tier,
        status=LicenseStatus.active,
    )


# ── Validate ───────────────────────────────────────────────────────────────


async def validate_license(
    req: ValidateLicenseRequest,
    session: AsyncSession,
) -> ValidateLicenseResponse:
    """Validate a license key + device fingerprint pair.

    Checks:
      1. License exists.
      2. License is not revoked.
      3. License is not expired.
      4. Device fingerprint matches (if previously bound).
    """
    result = await session.execute(
        select(License).where(License.license_key == req.license_key)
    )
    lic: License | None = result.scalar_one_or_none()

    if lic is None:
        return ValidateLicenseResponse(
            valid=False,
            status=LicenseStatus.expired,
            message="License key not found",
        )

    if lic.status == LicenseStatus.revoked.value:
        return ValidateLicenseResponse(
            valid=False,
            status=LicenseStatus.revoked,
            message="License key has been revoked",
        )

    if lic.status == LicenseStatus.regenerated.value:
        return ValidateLicenseResponse(
            valid=False,
            status=LicenseStatus.regenerated,
            message="License key has been regenerated (old key is invalid)",
        )

    if lic.is_expired():
        return ValidateLicenseResponse(
            valid=False,
            status=LicenseStatus.expired,
            message="License has expired",
        )

    # Device binding check
    if lic.device_fingerprint_hash is not None:
        provided_hash = _hash_fingerprint(req.device_fingerprint)
        if lic.device_fingerprint_hash != provided_hash:
            return ValidateLicenseResponse(
                valid=False,
                status=LicenseStatus(lic.status),
                message="Device fingerprint mismatch — license is bound to another device",
            )

    days_remaining = lic.days_remaining()
    lic_status = LicenseStatus(lic.status)
    return ValidateLicenseResponse(
        valid=True,
        status=lic_status,
        product_tier=ProductTier(lic.product_tier),
        days_remaining=days_remaining,
        trial_state=compute_trial_state(lic_status, days_remaining),
        message="License is valid",
    )


# ── Activate (first-time device binding) ───────────────────────────────────


async def activate_license(
    req: ActivateLicenseRequest,
    session: AsyncSession,
) -> ActivateLicenseResponse:
    """Activate a license by binding it to a device fingerprint.

    * First activation: binds the device and starts the 30-day timer.
    * Subsequent activation: validates that the same device is being used.
    """
    result = await session.execute(
        select(License).where(License.license_key == req.license_key)
    )
    lic: License | None = result.scalar_one_or_none()

    if lic is None:
        return ActivateLicenseResponse(
            success=False,
            license_key=req.license_key,
            product_tier=ProductTier.browser,
            status=LicenseStatus.expired,
            days_remaining=0,
            trial_state=TrialState.locked,
            message="License key not found",
        )

    if lic.status == LicenseStatus.revoked.value:
        return ActivateLicenseResponse(
            success=False,
            license_key=req.license_key,
            product_tier=ProductTier(lic.product_tier),
            status=LicenseStatus.revoked,
            days_remaining=0,
            trial_state=TrialState.locked,
            message="License key has been revoked",
        )

    # Name matching validation
    if req.name and req.name.strip():
        req_name = req.name.strip().lower()
        if lic.username:
            user_res = await session.execute(
                select(User).where(or_(User.username == lic.username, User.email == lic.username))
            )
            user: User | None = user_res.scalar_one_or_none()
            name_matches = False
            username_prefix = lic.username.split("@")[0].lower() if "@" in lic.username else lic.username.lower()
            if req_name == lic.username.lower() or req_name == username_prefix:
                name_matches = True
            elif user and (
                (user.full_name and (req_name == user.full_name.strip().lower() or req_name in user.full_name.strip().lower()))
                or (user.username and (req_name == user.username.strip().lower() or req_name == user.username.split("@")[0].lower()))
                or (user.email and (req_name == user.email.strip().lower() or req_name == user.email.split("@")[0].lower()))
            ):
                name_matches = True

            if not name_matches:
                return ActivateLicenseResponse(
                    success=False,
                    license_key=req.license_key,
                    product_tier=ProductTier(lic.product_tier),
                    status=LicenseStatus(lic.status),
                    days_remaining=lic.days_remaining(),
                    trial_state=compute_trial_state(LicenseStatus(lic.status), lic.days_remaining()),
                    message=f"Name '{req.name.strip()}' does not match the registered license owner ({lic.username}).",
                )
        else:
            lic.username = req.name.strip()

    # First activation
    if lic.device_fingerprint_hash is None:
        lic.device_fingerprint_hash = _hash_fingerprint(req.device_fingerprint)
        lic.device_name = req.device_name
        lic.activation_date = datetime.now(timezone.utc).replace(tzinfo=None)
        if lic.expiry_date is None:
            lic.expiry_date = License.compute_expiry(settings.license_expiry_days).replace(tzinfo=None)
        lic.status = "active"
        await session.flush()
        logger.info(
            "License activated: %s (device=%s)", req.license_key, req.device_name
        )

        days_remaining = lic.days_remaining()
        return ActivateLicenseResponse(
            success=True,
            license_key=lic.license_key,
            product_tier=ProductTier(lic.product_tier),
            status=LicenseStatus.active,
            days_remaining=days_remaining,
            trial_state=compute_trial_state(LicenseStatus.active, days_remaining),
            message="License activated successfully",
        )

    # Re-activation: check device binding
    if lic.device_fingerprint_hash != _hash_fingerprint(req.device_fingerprint):
        return ActivateLicenseResponse(
            success=False,
            license_key=req.license_key,
            product_tier=ProductTier(lic.product_tier),
            status=LicenseStatus(lic.status),
            days_remaining=lic.days_remaining(),
            trial_state=TrialState.locked,
            message="Device mismatch — this license is already bound to another device",
        )

    # Same device → refresh state
    lic_status = LicenseStatus(lic.status)
    days_remaining = lic.days_remaining()
    return ActivateLicenseResponse(
        success=True,
        license_key=lic.license_key,
        product_tier=ProductTier(lic.product_tier),
        status=lic_status,
        days_remaining=days_remaining,
        trial_state=compute_trial_state(lic_status, days_remaining),
        message="License already active on this device",
    )


# ── Regenerate ─────────────────────────────────────────────────────────────


async def regenerate_license(
    req: RegenerateLicenseRequest,
    session: AsyncSession,
) -> RegenerateLicenseResponse:
    """Regenerate a license key by license_key or email.

    Accepts either the original ``license_key`` or the registered ``email``
    (looked up via payment_txn_id metadata as a stub).

    The regeneration limit is enforced per original purchase.
    Regeneration count is cumulative across the key chain so that the
    per-purchase limit is not reset by issuing a new key.
    """
    lic: License | None = None

    # Lookup by license_key (preferred — precise match)
    if req.license_key is not None:
        result = await session.execute(
            select(License).where(License.license_key == req.license_key)
        )
        lic = result.scalar_one_or_none()

    # Lookup by email (stub: scans active/expired licenses where payment_txn_id
    # matches metadata tied to the email; in production this joins with payment
    # provider records)
    if lic is None and req.email is not None:
        result = await session.execute(
            select(License).where(
                License.status.in_(["active", "expired"]),
                License.regeneration_count < License.regeneration_limit,
            )
        )
        lic = result.scalar_one_or_none()

    if lic is None:
        return RegenerateLicenseResponse(
            success=False,
            message="No eligible license found for regeneration (limit reached or none exist)",
        )

    # Enforce regeneration limit per purchase
    if not lic.can_regenerate():
        return RegenerateLicenseResponse(
            success=False,
            message="Regeneration limit reached. Maximum 3 regenerations per purchase.",
        )

    # Mark old key as regenerated
    old_key = lic.license_key
    lic.status = "regenerated"
    lic.regeneration_count += 1

    # Generate new key — inherit the parent's regeneration count so the
    # per-purchase limit is cumulative across the entire key chain.
    new_key = License.generate_license_key()
    new_lic = License(
        license_key=new_key,
        product_tier=lic.product_tier,
        status="active",
        regeneration_count=lic.regeneration_count,
        regeneration_limit=lic.regeneration_limit,
        payment_txn_id=lic.payment_txn_id,
    )
    session.add(new_lic)
    await session.flush()

    logger.info(
        "License regenerated: %s -> %s (count=%d)",
        old_key,
        new_key,
        lic.regeneration_count,
    )

    return RegenerateLicenseResponse(
        success=True,
        new_license_key=new_key,
        message="License key regenerated successfully. Old key is now invalid.",
    )


# ── Revoke (admin) ─────────────────────────────────────────────────────────


async def revoke_license(
    req: RevokeLicenseRequest,
    session: AsyncSession,
) -> RevokeLicenseResponse:
    """Revoke a license key (admin action)."""
    result = await session.execute(
        select(License).where(License.license_key == req.license_key)
    )
    lic: License | None = result.scalar_one_or_none()

    if lic is None:
        return RevokeLicenseResponse(
            success=False,
            message="License key not found",
        )

    lic.status = "revoked"
    await session.flush()
    logger.info("License revoked: %s (reason=%s)", req.license_key, req.reason)

    return RevokeLicenseResponse(
        success=True,
        message="License key revoked successfully",
    )


# ── Unbind device (admin override for genuine device changes) ──────────────


async def unbind_device(
    req: UnbindLicenseRequest,
    session: AsyncSession,
) -> UnbindLicenseResponse:
    """Reset device binding on a license.

    This is an admin-only action used for the manual override flow when a user
    genuinely changes devices (e.g., lost phone, upgraded laptop).

    Resets the device_fingerprint_hash, device_name, and activation_date so the
    license can be re-activated on a new device without shortening the remaining
    licence term. The expiry_date is preserved.
    """
    result = await session.execute(
        select(License).where(License.license_key == req.license_key)
    )
    lic: License | None = result.scalar_one_or_none()

    if lic is None:
        return UnbindLicenseResponse(
            success=False,
            license_key=req.license_key,
            message="License key not found",
        )

    if lic.status == LicenseStatus.revoked.value:
        return UnbindLicenseResponse(
            success=False,
            license_key=req.license_key,
            message="License key has been revoked — cannot unbind a revoked license",
        )

    if lic.status == LicenseStatus.regenerated.value:
        return UnbindLicenseResponse(
            success=False,
            license_key=req.license_key,
            message="License key has been regenerated — use the new key instead",
        )

    if lic.device_fingerprint_hash is None:
        return UnbindLicenseResponse(
            success=False,
            license_key=req.license_key,
            message="License has no active device binding to unbind",
        )

    # Capture old binding info for audit
    old_device_hash = lic.device_fingerprint_hash
    old_device_name = lic.device_name

    # Reset device binding
    lic.device_fingerprint_hash = None
    lic.device_name = None
    lic.activation_date = None
    # Expiry_date is preserved so the user doesn't lose remaining time
    await session.flush()

    logger.info(
        "Device unbound: %s (old_device=%s, reason=%s)",
        req.license_key,
        old_device_name,
        req.reason,
    )

    return UnbindLicenseResponse(
        success=True,
        license_key=lic.license_key,
        message=(
            "Device binding reset successfully. "
            "The license can now be activated on a new device."
        ),
    )


# ── Admin: list licenses ───────────────────────────────────────────────────


async def list_licenses(
    session: AsyncSession,
    skip: int = 0,
    limit: int = 100,
    status_filter: str | None = None,
) -> list[LicenseResponse]:
    """List licenses with optional status filter and pagination."""
    query = select(License).order_by(License.created_at.desc()).offset(skip).limit(limit)

    if status_filter:
        query = query.where(License.status == status_filter)

    result = await session.execute(query)
    licenses = result.scalars().all()
    return [_license_to_response(lic) for lic in licenses]
