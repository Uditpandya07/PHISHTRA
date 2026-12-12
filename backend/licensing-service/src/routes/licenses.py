"""License management route handlers.

Privacy invariant: these endpoints process only license metadata.
No scanned URLs, browsing history, or user messages are accepted or processed.

RULE-S2: Rate limiting on key generation and validation endpoints.
RULE-S3: Audit logging for all license state changes.
RULE-A1: Admin endpoints require authentication.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import hashlib
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from src.auth import AdminRole, authenticate_admin, require_role
from src.audit import AuditEvent, record_audit_event
from src.database import get_session
from src.models import DeveloperTrialClaim, License, User
from src.rate_limit import limiter
from src.routes.users import get_current_user

from src.schemas import (
    ActivateLicenseRequest,
    ActivateLicenseResponse,
    GenerateLicenseRequest,
    GenerateLicenseResponse,
    LicenseResponse,
    RegenerateLicenseRequest,
    RegenerateLicenseResponse,
    RevokeLicenseRequest,
    RevokeLicenseResponse,
    UnbindLicenseRequest,
    UnbindLicenseResponse,
    ValidateLicenseRequest,
    ValidateLicenseResponse,
)
from src.services import license_service

router = APIRouter(prefix="/api/v1/licenses", tags=["licenses"])


@router.post(
    "/generate",
    response_model=GenerateLicenseResponse,
    status_code=status.HTTP_200_OK,
    summary="Generate a new license key",
    description="Creates a new cryptographically random UUID license key. "
    "Optionally tied to a payment transaction ID (stub). "
    "Rate-limited. Requires admin authentication.",
)
@limiter.limit("10/minute")
async def generate_license(
    request: Request,
    response: Response,
    req: GenerateLicenseRequest,
    session: AsyncSession = Depends(get_session),
    _admin = Depends(require_role(AdminRole.ADMIN)),
) -> GenerateLicenseResponse:
    result = await license_service.generate_license(req, session)
    # RULE-S3: Audit log for license generation
    record_audit_event(
        AuditEvent.LICENSE_GENERATED,
        {
            "license_key": result.license_key,
            "product_tier": req.product_tier,
            "payment_txn_id": req.payment_txn_id,
            "ip_address": request.client.host if request.client else None,
        },
    )
    return result


@router.post(
    "/validate",
    response_model=ValidateLicenseResponse,
    status_code=status.HTTP_200_OK,
    summary="Validate a license key",
    description="Validates a license key + device fingerprint pair. Returns "
    "validity status, days remaining, and optional block reason. "
    "Rate-limited to prevent brute-force attacks.",
)
@limiter.limit("30/minute")
async def validate_license(
    request: Request,
    response: Response,
    req: ValidateLicenseRequest,
    session: AsyncSession = Depends(get_session),
) -> ValidateLicenseResponse:
    result = await license_service.validate_license(req, session)
    # RULE-S3: Audit log validation events
    if result.valid:
        record_audit_event(
            AuditEvent.LICENSE_VALIDATED,
            {
                "license_key": req.license_key,
                "status": result.status.value,
                "days_remaining": result.days_remaining,
                "ip_address": request.client.host if request.client else None,
            },
        )
    else:
        record_audit_event(
            AuditEvent.LICENSE_VALIDATION_FAILED,
            {
                "license_key": req.license_key,
                "reason": result.message,
                "ip_address": request.client.host if request.client else None,
            },
        )
    return result


@router.post(
    "/activate",
    response_model=ActivateLicenseResponse,
    status_code=status.HTTP_200_OK,
    summary="Activate a license on a device",
    description="First-time activation binds the license to the requesting "
    "device fingerprint. Subsequent activations validate device match.",
)
@limiter.limit("20/minute")
async def activate_license(
    request: Request,
    response: Response,
    req: ActivateLicenseRequest,
    session: AsyncSession = Depends(get_session),
) -> ActivateLicenseResponse:
    result = await license_service.activate_license(req, session)
    # RULE-S3: Audit log for license activation
    record_audit_event(
        AuditEvent.LICENSE_ACTIVATED,
        {
            "license_key": req.license_key,
            "device_name": req.device_name,
            "success": result.success,
            "ip_address": request.client.host if request.client else None,
        },
    )
    return result


@router.post(
    "/regenerate",
    response_model=RegenerateLicenseResponse,
    status_code=status.HTTP_200_OK,
    summary="Regenerate a license key",
    description="Email-based rekey flow. The old key is marked as regenerated "
    "and a new key is issued. Enforces a regeneration limit (default 3).",
)
@limiter.limit("5/minute")
async def regenerate_license(
    request: Request,
    response: Response,
    req: RegenerateLicenseRequest,
    session: AsyncSession = Depends(get_session),
) -> RegenerateLicenseResponse:
    result = await license_service.regenerate_license(req, session)
    # RULE-S3: Audit log for license regeneration
    if result.success:
        record_audit_event(
            AuditEvent.LICENSE_REGENERATED,
            {
                "new_key": result.new_license_key,
                "ip_address": request.client.host if request.client else None,
            },
        )
    else:
        # req.email may be None when regenerating by license_key only
        redacted_email: str | None = None
        if req.email is not None:
            redacted_email = req.email[:3] + "..." if len(req.email) > 3 else req.email
        record_audit_event(
            AuditEvent.LICENSE_REGEN_LIMIT_REACHED,
            {
                "email": redacted_email,
                "ip_address": request.client.host if request.client else None,
            },
        )
    return result


@router.post(
    "/revoke",
    response_model=RevokeLicenseResponse,
    status_code=status.HTTP_200_OK,
    summary="Revoke a license key (admin)",
    description="Admin action to revoke a license key. Requires admin authentication. "
    "Rate-limited.",
)
@limiter.limit("20/minute")
async def revoke_license(
    request: Request,
    response: Response,
    req: RevokeLicenseRequest,
    session: AsyncSession = Depends(get_session),
    _admin = Depends(require_role(AdminRole.ADMIN)),
) -> RevokeLicenseResponse:
    result = await license_service.revoke_license(req, session)
    # RULE-S3: Audit log for license revocation
    record_audit_event(
        AuditEvent.LICENSE_REVOKED,
        {
            "license_key": req.license_key,
            "reason": req.reason,
            "ip_address": request.client.host if request.client else None,
        },
    )
    return result

@router.post(
    "/unbind",
    response_model=UnbindLicenseResponse,
    status_code=status.HTTP_200_OK,
    summary="Unbind a license from its device (admin override)",
    description="Admin action to reset device binding on a license. Used for "
    "the manual override flow when a user genuinely changes devices "
    "(e.g., lost phone, upgraded laptop). "
    "The expiry_date is preserved so the user doesn't lose remaining time. "
    "Requires admin authentication.",
)
@limiter.limit("10/minute")
async def unbind_device(
    request: Request,
    response: Response,
    req: UnbindLicenseRequest,
    session: AsyncSession = Depends(get_session),
    _admin = Depends(require_role(AdminRole.ADMIN)),
) -> UnbindLicenseResponse:
    result = await license_service.unbind_device(req, session)
    # RULE-S3: Audit log for device unbinding
    if result.success:
        record_audit_event(
            AuditEvent.LICENSE_DEVICE_UNBOUND,
            {
                "license_key": req.license_key,
                "reason": req.reason,
                "ip_address": request.client.host if request.client else None,
            },
        )
    return result


class PauseLicenseRequest(BaseModel):
    license_key: str
    reason: str | None = None


class ExtendLicenseRequest(BaseModel):
    license_key: str
    days: int = 30


@router.post("/pause", status_code=status.HTTP_200_OK, summary="Temporarily pause a license (admin)")
async def pause_license_route(
    request: Request,
    req: PauseLicenseRequest,
    session: AsyncSession = Depends(get_session),
    _admin = Depends(require_role(AdminRole.ADMIN)),
):
    res = await license_service.pause_license(req.license_key, req.reason, session)
    if res.get("success"):
        record_audit_event(
            AuditEvent.LICENSE_REVOKED,
            {"action": "pause_license", "license_key": req.license_key, "reason": req.reason},
        )
    return res


@router.post("/resume", status_code=status.HTTP_200_OK, summary="Resume a paused license (admin)")
async def resume_license_route(
    request: Request,
    req: PauseLicenseRequest,
    session: AsyncSession = Depends(get_session),
    _admin = Depends(require_role(AdminRole.ADMIN)),
):
    res = await license_service.resume_license(req.license_key, session)
    if res.get("success"):
        record_audit_event(
            AuditEvent.LICENSE_VALIDATED,
            {"action": "resume_license", "license_key": req.license_key},
        )
    return res


@router.post("/extend", status_code=status.HTTP_200_OK, summary="Extend license expiration (admin)")
async def extend_license_route(
    request: Request,
    req: ExtendLicenseRequest,
    session: AsyncSession = Depends(get_session),
    _admin = Depends(require_role(AdminRole.ADMIN)),
):
    if req.days < 1 or req.days > 3650:
        raise HTTPException(status_code=400, detail="Days must be between 1 and 3650.")
    res = await license_service.extend_license(req.license_key, req.days, session)
    if res.get("success"):
        record_audit_event(
            AuditEvent.LICENSE_VALIDATED,
            {"action": "extend_license", "license_key": req.license_key, "days": req.days},
        )
    return res


class SelfUnbindRequest(BaseModel):
    license_key: str = Field(..., min_length=36, max_length=36)


@router.post(
    "/self-unbind",
    status_code=status.HTTP_200_OK,
    summary="Self-service device transfer for authenticated license owner",
)
@limiter.limit("5/minute")
async def self_unbind_device(
    request: Request,
    response: Response,
    req: SelfUnbindRequest,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """Allow a verified user to unbind their own license (max 3 transfers per license) when reinstalling or changing devices."""
    res = await session.execute(select(License).where(License.license_key == req.license_key))
    lic = res.scalar_one_or_none()
    if lic is None:
        raise HTTPException(status_code=404, detail="License key not found.")

    owner = (lic.username or "").lower()
    if owner not in {current_user.username.lower(), current_user.email.lower()}:
        raise HTTPException(status_code=403, detail="This license key does not belong to your account.")

    if lic.status != "active":
        raise HTTPException(status_code=400, detail=f"Cannot unbind a {lic.status} license.")

    if lic.device_fingerprint_hash is None:
        return {
            "success": True,
            "transfers_remaining": max(0, lic.regeneration_limit - lic.regeneration_count),
            "message": "This license is already unbound and ready to activate on your device.",
        }

    if lic.regeneration_count >= lic.regeneration_limit:
        raise HTTPException(
            status_code=403,
            detail=f"Self-service device transfer limit ({lic.regeneration_limit}) reached. Please contact support for manual assistance.",
        )

    lic.device_fingerprint_hash = None
    lic.device_name = None
    lic.activation_date = None
    lic.regeneration_count += 1
    await session.commit()

    record_audit_event(
        AuditEvent.LICENSE_DEVICE_UNBOUND,
        {
            "action": "self_unbind",
            "license_key": lic.license_key,
            "username": current_user.username,
            "transfers_used": lic.regeneration_count,
            "ip_address": request.client.host if request.client else None,
        },
    )

    remaining = max(0, lic.regeneration_limit - lic.regeneration_count)
    return {
        "success": True,
        "transfers_remaining": remaining,
        "message": f"Device unbound successfully ({remaining} transfer(s) remaining). You can now activate on your new browser/device.",
    }


@router.get(
    "",
    response_model=list[LicenseResponse],
    summary="List licenses (admin)",
    description="List all licenses with optional status filter and pagination. "
    "Requires admin authentication.",
)
async def list_licenses(
    request: Request,
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=1000),
    status: str | None = Query(None, description="Filter by status"),
    session: AsyncSession = Depends(get_session),
    _admin = Depends(require_role(AdminRole.ADMIN, AdminRole.SUPPORT, AdminRole.READ_ONLY)),
) -> list[LicenseResponse]:
    return await license_service.list_licenses(session, skip=skip, limit=limit, status_filter=status)


class DeveloperTrialRequest(BaseModel):
    accepted_terms: bool


@router.post(
    "/developer-trial",
    status_code=status.HTTP_200_OK,
    summary="Claim a limited-time 7-day free developer extension trial",
)
@limiter.limit("10/minute")
async def claim_developer_trial(
    request: Request,
    response: Response,
    req: DeveloperTrialRequest,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """Issue a single 7-day developer trial license per IP address and user."""
    if not req.accepted_terms:
        raise HTTPException(
            status_code=400,
            detail="You must accept the Fair Use & Anti-Reverse-Engineering Terms before downloading.",
        )

    forwarded = request.headers.get("x-forwarded-for", "")
    client_ip = forwarded.split(",")[0].strip() if forwarded else (request.client.host if request.client else "unknown")
    ua_raw = request.headers.get("user-agent", "")
    ua_hash = hashlib.sha256(ua_raw.encode("utf-8")).hexdigest()[:32] if ua_raw else None

    existing = await session.execute(
        select(DeveloperTrialClaim).where(
            or_(
                DeveloperTrialClaim.ip_address == client_ip,
                DeveloperTrialClaim.username == current_user.username,
            )
        )
    )
    prior_claim = existing.scalar_one_or_none()
    if prior_claim is not None:
        raise HTTPException(
            status_code=403,
            detail="A 7-day free developer trial has already been claimed from this IP address or account. Creating new accounts for additional free trials is not permitted.",
        )

    now = datetime.now(timezone.utc).replace(tzinfo=None)
    expires_at = now + timedelta(days=7)
    license_key = License.generate_license_key()

    lic = License(
        license_key=license_key,
        product_tier="browser",
        plan_tier="developer_trial",
        max_devices=1,
        status="active",
        username=current_user.username,
        expiry_date=expires_at,
        notes=f"Developer 7-day free trial (IP: {client_ip})",
    )
    claim = DeveloperTrialClaim(
        username=current_user.username,
        ip_address=client_ip,
        user_agent_hash=ua_hash,
        license_key=license_key,
        accepted_fair_use_terms=True,
        expires_at=expires_at,
    )
    session.add(lic)
    session.add(claim)
    await session.commit()

    record_audit_event(
        AuditEvent.LICENSE_GENERATED,
        {
            "license_key": license_key,
            "product_tier": "browser",
            "username": current_user.username,
            "ip_address": client_ip,
            "trial_days": 7,
        },
    )

    return {
        "success": True,
        "license_key": license_key,
        "product_tier": "browser",
        "days_remaining": 7,
        "expires_at": expires_at.isoformat() + "Z",
        "ip_logged": client_ip,
        "message": "7-day developer trial license issued. Fair use terms recorded.",
    }


@router.get(
    "/download-extension",
    status_code=status.HTTP_200_OK,
    summary="Authenticated & IP-logged extension package download",
)
@limiter.limit("10/minute")
async def download_extension(
    request: Request,
    response: Response,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """Serve the Chromium extension ZIP only to authenticated users with an active license, logging IP."""
    res = await session.execute(
        select(License).where(
            or_(License.username == current_user.username, License.username == current_user.email),
            License.status == "active",
        )
    )
    active_lic = res.scalars().first()
    if active_lic is None:
        raise HTTPException(
            status_code=403,
            detail="An active license or 7-day developer trial is required to download the extension.",
        )

    forwarded = request.headers.get("x-forwarded-for", "")
    client_ip = forwarded.split(",")[0].strip() if forwarded else (request.client.host if request.client else "unknown")
    ua_raw = request.headers.get("user-agent", "")

    record_audit_event(
        AuditEvent.LICENSE_VALIDATED,
        {
            "action": "extension_zip_download",
            "license_key": active_lic.license_key,
            "username": current_user.username,
            "ip_address": client_ip,
            "user_agent": ua_raw[:160],
        },
    )

    zip_path = Path(__file__).resolve().parents[2] / "releases" / "phishtra-chrome.zip"
    if not zip_path.exists():
        raise HTTPException(status_code=404, detail="Extension release package not found on server.")

    return FileResponse(
        path=str(zip_path),
        media_type="application/zip",
        filename="phishtra-chrome.zip",
    )



