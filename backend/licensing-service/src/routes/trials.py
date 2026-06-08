"""Trial management route handlers.

Provides server-side trial enforcement endpoints so that client apps can
start and validate 30-day free trials with tamper-resistant JWT tokens.

Privacy invariant: these endpoints process only hashed device fingerprints.
No scanned URLs, browsing history, or user messages are accepted or processed.

RULE-S2: Rate limiting on trial endpoints.
RULE-S3: Audit logging for trial state changes.
RULE-P5: No scanned URLs, browsing history, or user message data is accepted.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from src.audit import AuditEvent, record_audit_event
from src.database import get_session
from src.rate_limit import limiter

from src.schemas import (
    TrialStartRequest,
    TrialStartResponse,
    TrialValidateRequest,
    TrialValidateResponse,
)
from src.services import trial_service

router = APIRouter(prefix="/api/v1/trials", tags=["trials"])


@router.post(
    "/start",
    response_model=TrialStartResponse,
    status_code=status.HTTP_200_OK,
    summary="Start a 30-day free trial",
    description="Starts a server-side 30-day free trial for the given device "
    "fingerprint. Returns a signed JWT token that the client can present "
    "for subsequent validation. If a trial already exists for this device, "
    "the existing trial is resumed (no second trial). "
    "Rate-limited to 10 requests per minute.",
)
@limiter.limit("10/minute")
async def start_trial(
    request: Request,
    response: Response,
    req: TrialStartRequest,
    session: AsyncSession = Depends(get_session),
) -> TrialStartResponse:
    """Start a new trial or resume an existing one for this device."""
    result = await trial_service.start_trial(req, session)

    # RULE-S3: Audit log for trial start
    record_audit_event(
        AuditEvent.TRIAL_STARTED,
        {
            "days_remaining": result.days_remaining,
            "has_token": bool(result.trial_token),
            "ip_address": request.client.host if request.client else None,
        },
    )
    return result


@router.post(
    "/validate",
    response_model=TrialValidateResponse,
    status_code=status.HTTP_200_OK,
    summary="Validate a trial token",
    description="Validates a signed JWT trial token against the server-side "
    "trial record. Verifies the token signature, device fingerprint match, "
    "and trial expiry. Returns the trial state and days remaining. "
    "Rate-limited to 30 requests per minute.",
)
@limiter.limit("30/minute")
async def validate_trial(
    request: Request,
    response: Response,
    req: TrialValidateRequest,
    session: AsyncSession = Depends(get_session),
) -> TrialValidateResponse:
    """Validate a trial token and return the current trial state."""
    result = await trial_service.validate_trial(req, session)

    # RULE-S3: Audit log for trial validation
    if result.valid:
        record_audit_event(
            AuditEvent.TRIAL_VALIDATED,
            {
                "state": result.state,
                "days_remaining": result.days_remaining,
                "ip_address": request.client.host if request.client else None,
            },
        )
    else:
        record_audit_event(
            AuditEvent.TRIAL_VALIDATION_FAILED,
            {
                "reason": result.message,
                "ip_address": request.client.host if request.client else None,
            },
        )
    return result

from src.auth import AdminRole, require_role
from src.schemas import TrialResponse

@router.get(
    "",
    response_model=list[TrialResponse],
    summary="List all free trials",
    description="Admin endpoint to view anonymous devices currently on 30-day trials."
)
async def list_trials_route(
    request: Request,
    skip: int = 0,
    limit: int = 100,
    session: AsyncSession = Depends(get_session),
    _admin = Depends(require_role(AdminRole.ADMIN, AdminRole.SUPPORT, AdminRole.READ_ONLY)),
) -> list[dict]:
    return await trial_service.list_trials(session, skip=skip, limit=limit)
