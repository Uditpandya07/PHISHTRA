"""Tests for the license usage analytics dashboard.

S6_5-T10: License usage analytics dashboard placeholder.

Privacy invariant:
  - Only aggregated license metadata (counts, distributions) is tested.
  - No scanned URLs, browsing history, or user messages appear in any test.
  - No individual license keys are exposed in analytics output assertions.
  - Device fingerprints are never included in analytics assertions.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from src.models import License, TelemetryEvent

from .conftest import ADMIN_HEADERS, ADMIN_KEY

pytestmark = pytest.mark.asyncio


class TestAnalyticsEndpoint:
    """S6_5-T10: License usage analytics dashboard endpoint."""

    async def test_analytics_empty_db(self, client: AsyncClient) -> None:
        """S6_5-T10: Should return empty analytics when no licenses exist."""
        response = await client.get(
            "/api/v1/admin/analytics", headers=ADMIN_HEADERS
        )
        assert response.status_code == 200
        data = response.json()
        assert data["active_licenses"] == 0
        assert data["expired_licenses"] == 0
        assert data["revoked_licenses"] == 0
        assert data["regenerated_licenses"] == 0
        assert data["total_regenerations"] == 0
        assert "tier_distribution" in data
        assert "expiry_distribution" in data
        assert "generated_at" in data

    async def test_analytics_after_activation(self, client: AsyncClient) -> None:
        """S6_5-T10: Should reflect a newly activated license."""
        # Create and activate a license
        gen_resp = await client.post(
            "/api/v1/licenses/generate",
            json={"product_tier": "browser"},
            headers=ADMIN_HEADERS,
        )
        key = gen_resp.json()["license_key"]

        await client.post(
            "/api/v1/licenses/activate",
            json={
                "license_key": key,
                "device_fingerprint": "test-device-fp",
            },
        )

        # Check analytics
        response = await client.get(
            "/api/v1/admin/analytics", headers=ADMIN_HEADERS
        )
        assert response.status_code == 200
        data = response.json()
        assert data["active_licenses"] >= 1

    async def test_analytics_tier_distribution(self, client: AsyncClient) -> None:
        """S6_5-T10: Should show correct tier distribution."""
        # Create licenses in different tiers
        for tier in ["browser", "android", "desktop"]:
            await client.post(
                "/api/v1/licenses/generate",
                json={"product_tier": tier},
                headers=ADMIN_HEADERS,
            )

        response = await client.get(
            "/api/v1/admin/analytics", headers=ADMIN_HEADERS
        )
        assert response.status_code == 200
        data = response.json()
        assert data["tier_distribution"].get("browser", 0) >= 1
        assert data["tier_distribution"].get("android", 0) >= 1
        assert data["tier_distribution"].get("desktop", 0) >= 1

    async def test_analytics_requires_admin_key(self, client: AsyncClient) -> None:
        """S6_5-T10: Should require admin authentication."""
        response = await client.get("/api/v1/admin/analytics")
        assert response.status_code == 401  # Unauthorized

    async def test_analytics_expiry_distribution(self, client: AsyncClient) -> None:
        """S6_5-T10: Should show expiry distribution buckets."""
        response = await client.get(
            "/api/v1/admin/analytics", headers=ADMIN_HEADERS
        )
        assert response.status_code == 200
        data = response.json()
        expiry = data["expiry_distribution"]
        expected_buckets = {
            "expired", "0_to_7_days", "8_to_14_days",
            "15_to_21_days", "22_to_30_days", "over_30_days", "no_expiry",
        }
        assert set(expiry.keys()) == expected_buckets

    @pytest.mark.parametrize(
        "days, bucket", [(7.5, "8_to_14_days"), (25, "22_to_30_days"), (300, "over_30_days")]
    )
    async def test_licenses_are_counted_by_the_days_they_have_left(
        self, client: AsyncClient, test_session: AsyncSession, days: float, bucket: str
    ) -> None:
        async def distribution() -> dict[str, int]:
            response = await client.get("/api/v1/admin/analytics", headers=ADMIN_HEADERS)
            return response.json()["expiry_distribution"]

        before = await distribution()
        expiry = datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(days=days)
        test_session.add(License(license_key="a-key", product_tier="browser", expiry_date=expiry))
        await test_session.flush()

        assert await distribution() == {**before, bucket: before[bucket] + 1}

    async def test_age_of_an_event_ignores_the_servers_time_zone(
        self, client: AsyncClient, test_session: AsyncSession
    ) -> None:
        test_session.add(TelemetryEvent(platform="browser", event_type="detection"))
        await test_session.flush()

        response = await client.get("/api/v1/admin/telemetry/dashboard", headers=ADMIN_HEADERS)

        assert response.json()["feed"][0]["time"] == "Just now"

    async def test_analytics_no_user_scan_data(self, client: AsyncClient) -> None:
        """S6_5-T10: Privacy invariant — analytics must never expose scan data."""
        response = await client.get(
            "/api/v1/admin/analytics", headers=ADMIN_HEADERS
        )
        assert response.status_code == 200
        data = response.json()
        # Assert no scan-related fields are present
        scan_fields = {"url", "scan", "browsing", "message", "notification",
                       "history", "redirect", "phishing"}
        for key in data:
            assert key.lower() not in scan_fields, (
                f"Analytics exposed scan-related field: {key}"
            )
