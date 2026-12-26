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
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from src.config import settings
from src.models import License, LicenseDevice, User
from src.schemas import (
    ActivateLicenseRequest,
    ActivateLicenseResponse,
    GenerateLicenseRequest,
    GenerateLicenseResponse,
    LicenseResponse,
    LicenseStatus,
    PLAN_MAX_DEVICES,
    PlanTier,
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
    resolved_max_devices = req.max_devices or PLAN_MAX_DEVICES.get(req.plan_tier, 5)

    lic = License(
        license_key=license_key,
        product_tier=req.product_tier.value,
        plan_tier=req.plan_tier.value,
        max_devices=resolved_max_devices,
        username=req.username,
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


def _is_admin_dev_license(lic: License) -> bool:
    """Return True if this license is the permanent Admin Development Master key."""
    return lic.payment_txn_id == "ADMIN-DEV-MASTER"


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

    if lic.status == LicenseStatus.paused.value:
        return ValidateLicenseResponse(
            valid=False,
            status=LicenseStatus.paused,
            message="Subscription temporarily paused by administrator",
        )

    if lic.status == LicenseStatus.regenerated.value:
        return ValidateLicenseResponse(
            valid=False,
            status=LicenseStatus.regenerated,
            message="License key has been regenerated (old key is invalid)",
        )

    if _is_admin_dev_license(lic) and lic.status == LicenseStatus.active.value:
        return ValidateLicenseResponse(
            valid=True,
            status=LicenseStatus.active,
            product_tier=ProductTier(lic.product_tier),
            days_remaining=9999,
            trial_state=TrialState.active,
            message="Admin Developer Master License (Unlimited)",
        )

    if lic.is_expired():
        return ValidateLicenseResponse(
            valid=False,
            status=LicenseStatus.expired,
            message="License has expired",
        )

    # Device binding check (supports multi-device LicenseDevice + legacy single hash)
    dev_res = await session.execute(
        select(LicenseDevice).where(LicenseDevice.license_id == lic.id)
    )
    bound_devices = dev_res.scalars().all()
    active_count = len(bound_devices) if bound_devices else (1 if lic.device_fingerprint_hash else 0)
    plan_tier_val = getattr(lic, "plan_tier", "developer_trial")
    max_devs = getattr(lic, "max_devices", 1)

    if bound_devices or lic.device_fingerprint_hash is not None:
        provided_hash = _hash_fingerprint(req.device_fingerprint)
        matched_multi = any(d.device_fingerprint_hash == provided_hash for d in bound_devices)
        matched_legacy = lic.device_fingerprint_hash == provided_hash
        if not matched_multi and not matched_legacy:
            return ValidateLicenseResponse(
                valid=False,
                status=LicenseStatus(lic.status),
                plan_tier=plan_tier_val,
                max_devices=max_devs,
                active_devices=active_count,
                message="Device fingerprint mismatch — license is bound to another device",
            )

    days_remaining = lic.days_remaining()
    lic_status = LicenseStatus(lic.status)
    return ValidateLicenseResponse(
        valid=True,
        status=lic_status,
        product_tier=ProductTier(lic.product_tier),
        plan_tier=plan_tier_val,
        max_devices=max_devs,
        active_devices=active_count,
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

    if lic.status == LicenseStatus.paused.value:
        return ActivateLicenseResponse(
            success=False,
            license_key=req.license_key,
            product_tier=ProductTier(lic.product_tier),
            status=LicenseStatus.paused,
            days_remaining=0,
            trial_state=TrialState.locked,
            message="Subscription temporarily paused by administrator",
        )

    if lic.status == LicenseStatus.regenerated.value:
        return ActivateLicenseResponse(
            success=False,
            license_key=req.license_key,
            product_tier=ProductTier(lic.product_tier),
            status=LicenseStatus.regenerated,
            days_remaining=0,
            trial_state=TrialState.locked,
            message="License key has been regenerated (old key is invalid)",
        )

    # Name matching validation
    new_owner: str | None = None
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
            new_owner = req.name.strip()

    # Admin Developer Master License override: unlimited reinstalls & no expiry
    if _is_admin_dev_license(lic):
        lic.username = lic.username or new_owner
        lic.device_fingerprint_hash = _hash_fingerprint(req.device_fingerprint)
        lic.device_name = req.device_name or "Admin Dev Browser"
        lic.activation_date = datetime.now(timezone.utc).replace(tzinfo=None)
        lic.expiry_date = datetime(2099, 12, 31, 23, 59, 59)
        lic.status = "active"
        await session.flush()
        return ActivateLicenseResponse(
            success=True,
            license_key=lic.license_key,
            product_tier=ProductTier(lic.product_tier),
            status=LicenseStatus.active,
            days_remaining=9999,
            trial_state=TrialState.active,
            message="Admin Developer Master License activated (Unlimited)",
        )

    # Multi-device + legacy activation enforcement
    provided_hash = _hash_fingerprint(req.device_fingerprint)
    plan_tier_val = getattr(lic, "plan_tier", "developer_trial")
    max_devs = max(1, int(getattr(lic, "max_devices", 1) or 1))

    dev_res = await session.execute(
        select(LicenseDevice).where(LicenseDevice.license_id == lic.id)
    )
    bound_devices = list(dev_res.scalars().all())
    # Backfill legacy single-device binding into LicenseDevice list view
    if not bound_devices and lic.device_fingerprint_hash is not None:
        legacy_dev = LicenseDevice(
            license_id=lic.id,
            device_fingerprint_hash=lic.device_fingerprint_hash,
            device_name=lic.device_name,
        )
        session.add(legacy_dev)
        bound_devices.append(legacy_dev)

    # Whoever activates an ownerless license first becomes its owner. Once it is in use on
    # another device, knowing the key is not enough.
    if new_owner and all(d.device_fingerprint_hash == provided_hash for d in bound_devices):
        lic.username = new_owner

    if any(d.device_fingerprint_hash == provided_hash for d in bound_devices):
        lic_status = LicenseStatus(lic.status)
        days_remaining = lic.days_remaining()
        return ActivateLicenseResponse(
            success=True,
            license_key=lic.license_key,
            product_tier=ProductTier(lic.product_tier),
            plan_tier=plan_tier_val,
            max_devices=max_devs,
            active_devices=len(bound_devices),
            status=lic_status,
            days_remaining=days_remaining,
            trial_state=compute_trial_state(lic_status, days_remaining),
            message="License already active on this device",
        )

    if len(bound_devices) >= max_devs:
        return ActivateLicenseResponse(
            success=False,
            license_key=req.license_key,
            product_tier=ProductTier(lic.product_tier),
            plan_tier=plan_tier_val,
            max_devices=max_devs,
            active_devices=len(bound_devices),
            status=LicenseStatus(lic.status),
            days_remaining=lic.days_remaining(),
            trial_state=TrialState.locked,
            message=(
                f"Device limit reached ({len(bound_devices)}/{max_devs} devices bound). "
                "Unbind a device in your portal first."
                if max_devs > 1
                else "Device mismatch — this license is already bound to another device"
            ),
        )

    new_dev = LicenseDevice(
        license_id=lic.id,
        device_fingerprint_hash=provided_hash,
        device_name=req.device_name,
    )
    session.add(new_dev)
    if lic.device_fingerprint_hash is None:
        lic.device_fingerprint_hash = provided_hash
        lic.device_name = req.device_name
    if lic.activation_date is None:
        lic.activation_date = datetime.now(timezone.utc).replace(tzinfo=None)
    if lic.expiry_date is None:
        lic.expiry_date = License.compute_expiry(settings.license_expiry_days).replace(tzinfo=None)
    lic.status = "active"
    await session.flush()
    logger.info(
        "License activated: %s (device=%s, slot=%d/%d)",
        req.license_key,
        req.device_name,
        len(bound_devices) + 1,
        max_devs,
    )

    days_remaining = lic.days_remaining()
    return ActivateLicenseResponse(
        success=True,
        license_key=lic.license_key,
        product_tier=ProductTier(lic.product_tier),
        plan_tier=plan_tier_val,
        max_devices=max_devs,
        active_devices=len(bound_devices) + 1,
        status=LicenseStatus.active,
        days_remaining=days_remaining,
        trial_state=compute_trial_state(LicenseStatus.active, days_remaining),
        message="License activated successfully",
    )


# ── Regenerate ─────────────────────────────────────────────────────────────


async def regenerate_license(
    req: RegenerateLicenseRequest,
    owner: User,
    session: AsyncSession,
) -> RegenerateLicenseResponse:
    """Replace the key of one of the signed-in owner's licenses.

    The license is named by its current ``license_key``, or by the owner's
    ``email`` if only one of their licenses can be regenerated.

    The regeneration limit is enforced per original purchase.
    Regeneration count is cumulative across the key chain so that the
    per-purchase limit is not reset by issuing a new key.
    """
    owner_names = [name.lower() for name in (owner.username, owner.email) if name]
    query = select(License).where(
        func.lower(License.username).in_(owner_names),
        License.status.in_(["active", "expired"]),
    )
    if req.license_key is not None:
        query = query.where(License.license_key == req.license_key)
    if req.email is not None:
        query = query.where(func.lower(License.username) == req.email.strip().lower())
    licenses = (await session.execute(query)).scalars().all()

    if not licenses:
        return RegenerateLicenseResponse(
            success=False,
            message="No eligible license found for regeneration (limit reached or none exist)",
        )

    # Enforce regeneration limit per purchase
    eligible = [lic for lic in licenses if lic.can_regenerate()]
    if not eligible:
        return RegenerateLicenseResponse(
            success=False,
            message="Regeneration limit reached. Maximum 3 regenerations per purchase.",
        )
    if len(eligible) > 1:
        return RegenerateLicenseResponse(
            success=False,
            message="You have several licenses. Send the license key of the one to replace.",
        )
    lic = eligible[0]

    # Mark old key as regenerated
    old_key, old_status = lic.license_key, lic.status
    lic.status = "regenerated"
    lic.regeneration_count += 1

    # Generate new key for the same purchase: same owner, plan and expiry. It inherits
    # the parent's regeneration count so the per-purchase limit is cumulative across
    # the entire key chain.
    new_key = License.generate_license_key()
    new_lic = License(
        license_key=new_key,
        product_tier=lic.product_tier,
        plan_tier=lic.plan_tier,
        max_devices=lic.max_devices,
        username=lic.username,
        status=old_status,
        expiry_date=lic.expiry_date,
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

    dev_check = await session.execute(
        select(LicenseDevice).where(LicenseDevice.license_id == lic.id)
    )
    bound_rows = dev_check.scalars().all()
    if lic.device_fingerprint_hash is None and not bound_rows:
        return UnbindLicenseResponse(
            success=False,
            license_key=req.license_key,
            message="License has no active device binding to unbind",
        )

    # Capture old binding info for audit
    old_device_hash = lic.device_fingerprint_hash
    old_device_name = lic.device_name

    # Reset device bindings (both multi-device table and legacy column)
    await session.execute(delete(LicenseDevice).where(LicenseDevice.license_id == lic.id))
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


async def pause_license(
    license_key: str,
    reason: str | None,
    session: AsyncSession,
) -> dict:
    """Temporarily pause an active license (admin action)."""
    result = await session.execute(select(License).where(License.license_key == license_key))
    lic: License | None = result.scalar_one_or_none()
    if lic is None:
        return {"success": False, "message": "License key not found"}
    if lic.status != LicenseStatus.active.value:
        return {"success": False, "message": f"Only active licenses can be paused (current: {lic.status})"}
    lic.status = LicenseStatus.paused.value
    if reason:
        lic.notes = f"{lic.notes + ' | ' if lic.notes else ''}Paused: {reason}"
    await session.flush()
    return {"success": True, "message": "Subscription temporarily paused"}


async def resume_license(
    license_key: str,
    session: AsyncSession,
) -> dict:
    """Resume a paused license back to active (admin action)."""
    result = await session.execute(select(License).where(License.license_key == license_key))
    lic: License | None = result.scalar_one_or_none()
    if lic is None:
        return {"success": False, "message": "License key not found"}
    if lic.status != LicenseStatus.paused.value:
        return {"success": False, "message": f"Only paused licenses can be resumed (current: {lic.status})"}
    lic.status = LicenseStatus.active.value
    await session.flush()
    return {"success": True, "message": "Subscription resumed successfully"}


async def extend_license(
    license_key: str,
    days: int,
    session: AsyncSession,
) -> dict:
    """Extend a license's expiry date by N days (admin action)."""
    result = await session.execute(select(License).where(License.license_key == license_key))
    lic: License | None = result.scalar_one_or_none()
    if lic is None:
        return {"success": False, "message": "License key not found"}
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    base_date = lic.expiry_date if (lic.expiry_date and lic.expiry_date > now) else now
    lic.expiry_date = base_date + timedelta(days=days)
    if lic.status == LicenseStatus.expired.value:
        lic.status = LicenseStatus.active.value
    await session.flush()
    return {
        "success": True,
        "expiry_date": lic.expiry_date.isoformat() + "Z",
        "days_remaining": lic.days_remaining(),
        "message": f"License extended by {days} days",
    }


async def list_licenses(
    session: AsyncSession,
    skip: int = 0,
    limit: int = 100,
    status_filter: str | None = None,
) -> list[LicenseResponse]:
    """List licenses with optional status filter, joined user & trial IP metadata."""
    from src.models import DeveloperTrialClaim

    query = select(License).order_by(License.created_at.desc()).offset(skip).limit(limit)

    if status_filter:
        query = query.where(License.status == status_filter)

    result = await session.execute(query)
    licenses = result.scalars().all()

    users_res = await session.execute(select(User))
    users = users_res.scalars().all()
    user_map: dict[str, User] = {}
    for u in users:
        if u.username:
            user_map[u.username.lower()] = u
        if u.email:
            user_map[u.email.lower()] = u

    claims_res = await session.execute(select(DeveloperTrialClaim))
    claims_map = {c.license_key: c for c in claims_res.scalars().all()}

    enriched: list[LicenseResponse] = []
    for lic in licenses:
        base = _license_to_response(lic)
        u = user_map.get((lic.username or "").lower())
        claim = claims_map.get(lic.license_key)
        enriched.append(
            base.model_copy(
                update={
                    "username": lic.username,
                    "user_email": u.email if u else (lic.username if lic.username and "@" in lic.username else None),
                    "user_full_name": u.full_name if u else None,
                    "user_organization": u.organization if u else None,
                    "user_country": u.country if u else None,
                    "payment_txn_id": lic.payment_txn_id,
                    "trial_ip_address": claim.ip_address if claim else None,
                }
            )
        )
    return enriched
