"""Tests for the Stripe payment webhook integration.

Privacy invariant:
  - No card numbers, CVVs, or full payment credentials are ever stored.
"""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import time

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
import stripe

from src.config import settings
from src.models import License
from src.services import license_service

from .conftest import ADMIN_HEADERS

pytestmark = pytest.mark.asyncio

PRIVATE_SECRET = "whsec_only_used_in_tests"


async def _send_paid_event(client: AsyncClient, txn_id: str, secret: str) -> Response:
    """Report a paid checkout, signed the way Stripe signs it."""
    body = json.dumps(
        {
            "id": "evt_test",
            "object": "event",
            "type": "checkout.session.completed",
            "data": {
                "object": {
                    "id": txn_id,
                    "object": "checkout.session",
                    "metadata": {
                        "product_tier": "browser",
                        "plan_tier": "pro_shield",
                        "username": "buyer@phishtra-test.com",
                    },
                }
            },
        }
    )
    timestamp = int(time.time())
    signature = hmac.new(secret.encode(), f"{timestamp}.{body}".encode(), hashlib.sha256)
    return await client.post(
        "/api/v1/payment/webhook",
        content=body,
        headers={"Stripe-Signature": f"t={timestamp},v1={signature.hexdigest()}"},
    )


async def _license_for(session: AsyncSession, txn_id: str) -> License | None:
    result = await session.execute(select(License).where(License.payment_txn_id == txn_id))
    return result.scalar_one_or_none()


async def _count_licenses(session: AsyncSession, txn_id: str) -> int | None:
    return await session.scalar(
        select(func.count(License.id)).where(License.payment_txn_id == txn_id)
    )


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


@pytest.mark.usefixtures("clears_database")
class TestWebhookSecret:
    """Only Stripe may report a payment, so the signing secret must be a private one."""

    @pytest.mark.parametrize("secret", ["whsec_...", "", "   "])
    async def test_forged_payment_is_refused_while_the_secret_is_public(
        self,
        client: AsyncClient,
        test_session: AsyncSession,
        monkeypatch: pytest.MonkeyPatch,
        caplog: pytest.LogCaptureFixture,
        secret: str,
    ) -> None:
        monkeypatch.setattr(settings, "environment", "production")
        monkeypatch.setattr(settings, "stripe_webhook_secret", secret)

        response = await _send_paid_event(client, "cs_forged", secret)

        assert response.status_code == 503
        assert "PG_LICENSING_STRIPE_WEBHOOK_SECRET" in caplog.text
        assert await _license_for(test_session, "cs_forged") is None

    async def test_payment_signed_with_another_secret_is_refused(
        self, client: AsyncClient, test_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(settings, "environment", "production")
        monkeypatch.setattr(settings, "stripe_webhook_secret", PRIVATE_SECRET)

        response = await _send_paid_event(client, "cs_forged", "whsec_...")

        assert response.status_code == 400
        assert await _license_for(test_session, "cs_forged") is None

    @pytest.mark.parametrize(
        "environment, secret", [("production", PRIVATE_SECRET), ("development", "whsec_...")]
    )
    async def test_real_payment_issues_the_license(
        self,
        client: AsyncClient,
        test_session: AsyncSession,
        monkeypatch: pytest.MonkeyPatch,
        environment: str,
        secret: str,
    ) -> None:
        monkeypatch.setattr(settings, "environment", environment)
        monkeypatch.setattr(settings, "stripe_webhook_secret", secret)

        response = await _send_paid_event(client, "cs_paid", secret)

        assert response.status_code == 200
        license_ = await _license_for(test_session, "cs_paid")
        assert license_.username == "buyer@phishtra-test.com"
        assert (license_.plan_tier, license_.max_devices) == ("pro_shield", 5)


@pytest.mark.usefixtures("clears_database")
class TestRepeatedReports:
    """Stripe can report one payment several times. It still buys only one license."""

    @pytest.fixture(autouse=True)
    def private_secret(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setattr(settings, "stripe_webhook_secret", PRIVATE_SECRET)

    async def test_repeated_report_issues_no_second_license(
        self, client: AsyncClient, test_session: AsyncSession
    ) -> None:
        for _ in range(2):
            response = await _send_paid_event(client, "cs_twice", PRIVATE_SECRET)
            assert response.status_code == 200

        assert await _count_licenses(test_session, "cs_twice") == 1

    async def test_reports_arriving_together_issue_one_license(
        self, client: AsyncClient, test_session: AsyncSession, real_sessions: None
    ) -> None:
        responses = await asyncio.gather(
            *(_send_paid_event(client, "cs_together", PRIVATE_SECRET) for _ in range(10))
        )

        assert {response.status_code for response in responses} == {200}
        assert await _count_licenses(test_session, "cs_together") == 1

    async def test_payment_licensed_by_hand_gets_no_second_license(
        self, client: AsyncClient, test_session: AsyncSession
    ) -> None:
        by_hand = await client.post(
            "/api/v1/licenses/generate",
            json={"product_tier": "browser", "payment_txn_id": "cs_by_hand"},
            headers=ADMIN_HEADERS,
        )
        assert by_hand.status_code == 200

        response = await _send_paid_event(client, "cs_by_hand", PRIVATE_SECRET)

        assert response.status_code == 200
        assert await _count_licenses(test_session, "cs_by_hand") == 1

    async def test_buyer_gets_the_license_when_a_failed_report_is_repeated(
        self,
        client: AsyncClient,
        test_session: AsyncSession,
        real_sessions: None,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        async def fail(*args) -> None:
            raise RuntimeError("database trouble")

        with monkeypatch.context() as trouble:
            trouble.setattr(license_service, "generate_license", fail)
            failed = await _send_paid_event(client, "cs_retried", PRIVATE_SECRET)
        assert failed.status_code == 500

        repeated = await _send_paid_event(client, "cs_retried", PRIVATE_SECRET)

        assert repeated.status_code == 200
        assert await _count_licenses(test_session, "cs_retried") == 1

    async def test_every_payment_gets_its_own_license(
        self, client: AsyncClient, test_session: AsyncSession
    ) -> None:
        for txn_id in ("cs_first", "cs_second"):
            await _send_paid_event(client, txn_id, PRIVATE_SECRET)
            assert await _count_licenses(test_session, txn_id) == 1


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
