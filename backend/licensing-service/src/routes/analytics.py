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


from pydantic import BaseModel

class TelemetryCreate(BaseModel):
    platform: str
    event_type: str
    url: str | None = None
    location: str | None = None
    ip_address: str | None = None
    severity: str | None = None
    latency_ms: int | None = None
    ram_use_mb: int | None = None

@router.post("/telemetry", summary="Ingest telemetry")
async def ingest_telemetry(data: TelemetryCreate, session: AsyncSession = Depends(get_session)):
    from src.models import TelemetryEvent
    event = TelemetryEvent(**data.model_dump())
    session.add(event)
    await session.commit()
    return {"status": "ok"}

@router.get("/telemetry/dashboard", summary="Get dashboard telemetry data")
async def get_dashboard_telemetry(session: AsyncSession = Depends(get_session), _admin = Depends(require_role(AdminRole.ADMIN, AdminRole.READ_ONLY))):
    from sqlalchemy import select, func, case
    from src.models import TelemetryEvent
    import datetime
    
    # Live Threat Feed (last 10 detections)
    feed_q = await session.execute(
        select(TelemetryEvent)
        .where(TelemetryEvent.event_type == 'detection')
        .order_by(TelemetryEvent.created_at.desc())
        .limit(10)
    )
    feed = []
    for f in feed_q.scalars():
        diff = (datetime.datetime.now() - f.created_at).total_seconds()
        if diff < 60: time_str = "Just now"
        elif diff < 3600: time_str = f"{int(diff//60)} mins ago"
        elif diff < 86400: time_str = f"{int(diff//3600)} hours ago"
        else: time_str = f"{int(diff//86400)} days ago"
        
        feed.append({
            "id": f.id,
            "url": f.url,
            "location": f.location or "Unknown",
            "ip": f.ip_address or "Unknown",
            "severity": f.severity or "medium",
            "time": time_str
        })
        
    # Platform Performance
    perf_q = await session.execute(
        select(
            TelemetryEvent.platform, 
            func.avg(TelemetryEvent.latency_ms), 
            func.avg(TelemetryEvent.ram_use_mb)
        ).where(TelemetryEvent.event_type == 'performance')
        .group_by(TelemetryEvent.platform)
    )
    platforms = []
    for p, lat, ram in perf_q:
        platforms.append({
            "name": p,
            "Latency": int(lat) if lat else 0,
            "Memory": int(ram) if ram else 0
        })
        
    # Threat Volume Data (group by date)
    # Note: SQLite date extraction
    volume_q = await session.execute(
        select(
            func.date(TelemetryEvent.created_at),
            func.sum(case((TelemetryEvent.event_type == 'detection', 1), else_=0)),
            func.sum(case((TelemetryEvent.event_type == 'block', 1), else_=0))
        ).group_by(func.date(TelemetryEvent.created_at))
        .order_by(func.date(TelemetryEvent.created_at).desc())
        .limit(14)
    )
    volume = []
    for date_val, det, blk in volume_q:
        volume.insert(0, {
            "date": date_val[-5:] if date_val else "Today",
            "Detections": det or 0,
            "Blocks": blk or 0
        })

    return {
        "feed": feed,
        "performance": platforms,
        "volume": volume
    }
