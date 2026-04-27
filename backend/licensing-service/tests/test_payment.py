"""Tests for the payment webhook stub.

S6_5-T9: Payment provider placeholder stub/fake payment confirmation endpoint.

Privacy invariant:
  - No card numbers, CVVs, or full payment credentials are ever stored.
  - No scanned URLs, browsing history, or user messages are processed.
  - Payment transaction IDs are anonymized references only.
"""

from __future__ import annotations

import pytest
from httpx import AsyncClient

pytestmark = pytest.mark.asyncio


class TestPaymentWebhookStub:
    """S6_5-T9: Payment provider placeholder stub endpoint."""

    async def test_webhook_successful_payment(self, client: AsyncClient) -> None:
        """S6_5-T9: Should accept a completed payment webhook and generate license."""
        response = await client.post(
            "/api/v1/payment/webhook",
            json={
                "txn_id": "txn_test_success_001",
                "status": "completed",
                "product_tier": "browser",
                "email": "test@example.com",
            },
        )
        assert response.status_code == 200
        data = response.json()
        assert data["received"] is True
        assert data["txn_id"] == "txn_test_success_001"
        assert "License key generated" in data["message"]


    async def test_webhook_pending_status(self, client: AsyncClient) -> None:
        """S6_5-T9: Should acknowledge but not process non-completed payments."""
        response = await client.post(
            "/api/v1/payment/webhook",
            json={
                "txn_id": "txn_test_pending_001",
                "status": "pending",
                "product_tier": "android",
            },
        )
        assert response.status_code == 200
        data = response.json()
        assert data["received"] is True
        assert "no action taken" in data["message"]

    async def test_webhook_failed_status(self, client: AsyncClient) -> None:
        """S6_5-T9: Should acknowledge but not process failed payments."""
        response = await client.post(
            "/api/v1/payment/webhook",
            json={
                "txn_id": "txn_test_failed_001",
                "status": "failed",
                "product_tier": "desktop",
            },
        )
        assert response.status_code == 200
        data = response.json()
        assert data["received"] is True
        assert "no action taken" in data["message"]

    async def test_webhook_with_metadata(self, client: AsyncClient) -> None:
        """S6_5-T9: Should accept optional metadata in webhook payload."""
        response = await client.post(
            "/api/v1/payment/webhook",
            json={
                "txn_id": "txn_test_meta_001",
                "status": "completed",
                "product_tier": "browser",
                "metadata": {
                    "coupon_code": "LAUNCH30",
                    "referrer": "twitter",
                },
            },
        )
        assert response.status_code == 200
        data = response.json()
        assert data["received"] is True
        assert data["txn_id"] == "txn_test_meta_001"

    async def test_webhook_invalid_tier(self, client: AsyncClient) -> None:
        """S6_5-T9: Should reject an invalid product tier in webhook payload."""
        response = await client.post(
            "/api/v1/payment/webhook",
            json={
                "txn_id": "txn_test_invalid_tier",
                "status": "completed",
                "product_tier": "invalid_tier_xyz",
            },
        )
        assert response.status_code == 422  # Validation error

    async def test_webhook_duplicate_txn_id(self, client: AsyncClient) -> None:
        """S6_5-T9: Should handle duplicate transaction IDs gracefully."""
        # Send same txn_id twice
        for _ in range(2):
            response = await client.post(
                "/api/v1/payment/webhook",
                json={
                    "txn_id": "txn_test_dup_001",
                    "status": "completed",
                    "product_tier": "browser",
                },
            )
            assert response.status_code == 200
            data = response.json()
            assert data["received"] is True

    async def test_webhook_missing_txn_id(self, client: AsyncClient) -> None:
        """S6_5-T9: Should reject webhook without transaction ID."""
        response = await client.post(
            "/api/v1/payment/webhook",
            json={
                "status": "completed",
                "product_tier": "browser",
            },
        )
        assert response.status_code == 422  # Validation error


class TestPaymentConfig:
    """S6_5-T9: Payment provider configuration status endpoint."""

    async def test_payment_config_returns_info(self, client: AsyncClient) -> None:
        """S6_5-T9: Should return payment provider configuration details."""
        response = await client.get("/api/v1/payment/config")
        assert response.status_code == 200
        data = response.json()
        assert data["provider"] == "stub"
        assert data["environment"] == "test"
        assert "integration_status" in data
        assert "timestamp" in data

    async def test_payment_config_no_auth_required(self, client: AsyncClient) -> None:
        """S6_5-T9: Config endpoint should be publicly accessible."""
        response = await client.get("/api/v1/payment/config")
        assert response.status_code == 200
