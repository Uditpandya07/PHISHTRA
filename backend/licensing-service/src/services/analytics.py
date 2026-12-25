"""License usage analytics queries for the licensing service.

S6_5-T10: License usage analytics dashboard placeholder.

Privacy invariant:
  - Only license metadata (statuses, counts, timestamps) is aggregated.
  - No scanned URLs, browsing history, or user messages are ever processed.
  - No individual license keys are exposed in aggregate analytics.
  - Device fingerprints are never included in analytics output.
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from src.models import License, days_until

logger = logging.getLogger(__name__)


async def get_analytics_summary(session: AsyncSession) -> dict[str, Any]:
    """Return aggregate license analytics for the admin dashboard.

    Returns a dictionary with:
      - total_activations: count of licenses that have been activated
      - active_licenses: count of currently active licenses
      - expired_licenses: count of expired licenses
      - revoked_licenses: count of revoked licenses
      - regenerated_licenses: count of regenerated (old) licenses
      - total_regenerations: sum of regeneration_count across all licenses
      - expiry_distribution: dict with labels and counts for days-remaining buckets
      - tier_distribution: dict mapping product_tier to count
    """
    now = datetime.now(timezone.utc).replace(tzinfo=None)

    # Total counts by status
    result = await session.execute(
        select(License.status, func.count(License.id)).group_by(License.status)
    )
    status_counts: dict[str, int] = {}
    for row in result.all():
        status_counts[row[0]] = row[1]

    # Sum of regeneration_count across all licenses
    result = await session.execute(
        select(func.coalesce(func.sum(License.regeneration_count), 0))
    )
    total_regenerations: int = result.scalar() or 0

    # Calculate expiry distribution for active/expired licenses
    active_result = await session.execute(
        select(License.expiry_date).where(
            License.status.in_(["active"])
        )
    )
    expiry_dates = active_result.scalars().all()

    expiry_buckets = {
        "expired": 0,
        "0_to_7_days": 0,
        "8_to_14_days": 0,
        "15_to_21_days": 0,
        "22_to_30_days": 0,
        "over_30_days": 0,
        "no_expiry": 0,
    }

    for ed in expiry_dates:
        if ed is None:
            expiry_buckets["no_expiry"] += 1
        elif now > ed:
            expiry_buckets["expired"] += 1
        else:
            days_remaining = days_until(ed)
            if days_remaining <= 7:
                expiry_buckets["0_to_7_days"] += 1
            elif days_remaining <= 14:
                expiry_buckets["8_to_14_days"] += 1
            elif days_remaining <= 21:
                expiry_buckets["15_to_21_days"] += 1
            elif days_remaining <= 30:
                expiry_buckets["22_to_30_days"] += 1
            else:
                expiry_buckets["over_30_days"] += 1

    # Tier distribution
    result = await session.execute(
        select(License.product_tier, func.count(License.id)).group_by(
            License.product_tier
        )
    )
    tier_distribution: dict[str, int] = {}
    for row in result.all():
        tier_distribution[row[0]] = row[1]

    total_activations = len([
        s for s, c in status_counts.items()
    ])

    return {
        "total_activations": status_counts.get("active", 0)
        + status_counts.get("expired", 0)
        + status_counts.get("regenerated", 0),
        "active_licenses": status_counts.get("active", 0),
        "expired_licenses": status_counts.get("expired", 0),
        "revoked_licenses": status_counts.get("revoked", 0),
        "regenerated_licenses": status_counts.get("regenerated", 0),
        "total_regenerations": total_regenerations,
        "expiry_distribution": expiry_buckets,
        "tier_distribution": tier_distribution,
        "generated_at": now.isoformat(),
    }
