"""License usage analytics API endpoints.

S6_5-T10: License usage analytics dashboard placeholder.

Privacy invariant:
  - Only aggregated license metadata is returned (counts, distributions).
  - No scanned URLs, browsing history, or user messages are ever accepted or returned.
  - No individual license keys are exposed in analytics output.
  - Device fingerprints are never included in analytics output.
"""

from __future__ import annotations

import logging
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from src.auth import AdminRole, require_role
from src.database import get_session
from src.services.analytics import get_analytics_summary

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/admin", tags=["analytics"])


@router.get(
    "/analytics",
    summary="License usage analytics (admin)",
    description=(
        "Returns aggregated license usage statistics for the admin dashboard. "
        "Includes total activations, active/expired/revoked/regenerated counts, "
        "total regenerations, expiry distribution by days-remaining buckets, "
        "and tier distribution. Requires admin authentication. "
        "No individual scan data or user content is ever exposed."
    ),
)
async def analytics(
    session: AsyncSession = Depends(get_session),
    _admin = Depends(require_role(AdminRole.ADMIN, AdminRole.READ_ONLY)),
) -> dict[str, Any]:
    """Return aggregate license analytics for admin dashboard."""
    logger.info("Admin analytics requested by user '%s'", _admin.sub)
    return await get_analytics_summary(session)
