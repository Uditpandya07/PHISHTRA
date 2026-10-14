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
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from pydantic import BaseModel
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



