"""Tests for the Stripe payment webhook integration.

Privacy invariant:
  - No card numbers, CVVs, or full payment credentials are ever stored.
"""

from __future__ import annotations

import pytest
from httpx import AsyncClient
import stripe

pytestmark = pytest.mark.asyncio


class TestStripePaymentWebhook:
    """Tests for Stripe webhook endpoint."""

    async def test_webhook_missing_signature(self, client: AsyncClient) -> None:
        """Should reject webhook without Stripe-Signature header."""
        response = await client.post(
            "/api/v1/payment/webhook",
            json={"type": "checkout.session.completed"},
        )
        assert response.status_code == 400
        assert "Missing signature" in response.json()["detail"]

    async def test_webhook_invalid_signature(self, client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
        """Should reject webhook with invalid signature."""
        def mock_construct_event(*args, **kwargs):
            raise stripe.error.SignatureVerificationError("invalid sig", "sig")
        monkeypatch.setattr(stripe.Webhook, "construct_event", mock_construct_event)
        
        response = await client.post(
            "/api/v1/payment/webhook",
            headers={"Stripe-Signature": "invalid"},
            content=b'{"type":"checkout.session.completed"}',
        )
        assert response.status_code == 400
        assert "Invalid signature" in response.json()["detail"]

    async def test_webhook_successful_payment(self, client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
        """Should accept a completed payment webhook and generate license."""
        # Mock Stripe's construct_event to bypass actual cryptographic verification
        def mock_construct_event(*args, **kwargs):
            return {
                "type": "checkout.session.completed",
                "data": {
                    "object": {
                        "id": "cs_test_success_001",
                        "metadata": {
                            "product_tier": "browser"
                        }
                    }
                }
            }
        
        monkeypatch.setattr(stripe.Webhook, "construct_event", mock_construct_event)

        response = await client.post(
            "/api/v1/payment/webhook",
            headers={"Stripe-Signature": "t=123,v1=valid_sig"},
            content=b'{"type": "checkout.session.completed"}',
        )
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "success"

    async def test_webhook_ignored_event_type(self, client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
        """Should acknowledge but not process non-checkout events."""
        def mock_construct_event(*args, **kwargs):
            return {
                "type": "payment_intent.created",
                "data": {"object": {"id": "pi_123"}}
            }
        
        monkeypatch.setattr(stripe.Webhook, "construct_event", mock_construct_event)

        response = await client.post(
            "/api/v1/payment/webhook",
            headers={"Stripe-Signature": "t=123,v1=valid_sig"},
            content=b'{"type": "payment_intent.created"}',
        )
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "success"


class TestPaymentConfig:
    """Payment provider configuration status endpoint."""

    async def test_payment_config_returns_stripe_info(self, client: AsyncClient) -> None:
        """Should return Stripe configuration details."""
        response = await client.get("/api/v1/payment/config")
        assert response.status_code == 200
        data = response.json()
        assert data["provider"] == "stripe"
        assert data["environment"] in ["test", "live"]
        assert "timestamp" in data
