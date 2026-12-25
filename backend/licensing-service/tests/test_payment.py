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
from collections.abc import Awaitable, Callable
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
import pytest_asyncio
from httpx import AsyncClient, Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
import stripe

from src.config import settings
from src.models import License, User
from src.services import license_service

from .conftest import ADMIN_HEADERS, auth_headers

pytestmark = pytest.mark.asyncio

PRIVATE_SECRET = "whsec_only_used_in_tests"

# Buys a license, activates it and returns its key.
Buy = Callable[..., Awaitable[str]]


async def _send_event(
    client: AsyncClient, event_type: str, reported: dict, secret: str = PRIVATE_SECRET
) -> Response:
    """Report an event, signed the way Stripe signs it."""
    timestamp = int(time.time())
    body = json.dumps(
        {
            "id": "evt_test",
            "object": "event",
            "type": event_type,
            "created": timestamp,
            "data": {"object": reported},
        }
    )
    signature = hmac.new(secret.encode(), f"{timestamp}.{body}".encode(), hashlib.sha256)
    return await client.post(
        "/api/v1/payment/webhook",
        content=body,
        headers={"Stripe-Signature": f"t={timestamp},v1={signature.hexdigest()}"},
    )


async def _send_paid_event(client: AsyncClient, txn_id: str, secret: str) -> Response:
    checkout = {
        "id": txn_id,
        "object": "checkout.session",
        "metadata": {
            "product_tier": "browser",
            "plan_tier": "pro_shield",
            "username": "buyer@phishtra-test.com",
        },
    }
    return await _send_event(client, "checkout.session.completed", checkout, secret)


def _invoice(period_end: datetime, subscription: str = "sub_1", reason: str = "subscription_cycle") -> dict:
    """An invoice as Stripe reports it since its API version of March 2025."""
    return {
        "id": "in_test",
        "object": "invoice",
        "billing_reason": reason,
        "parent": {
            "type": "subscription_details",
            "subscription_details": {"subscription": subscription},
        },
        "lines": {"data": [{"period": {"start": 0, "end": int(period_end.timestamp())}}]},
    }


async def _validate(client: AsyncClient, license_key: str) -> dict:
    response = await client.post(
        "/api/v1/licenses/validate",
        json={"license_key": license_key, "device_fingerprint": "laptop"},
    )
    return response.json()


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


@pytest.mark.usefixtures("clears_database")
class TestPaidPeriod:
    """A license lasts as long as its owner keeps paying, plus the grace days."""

    @pytest_asyncio.fixture
    async def buy(self, client: AsyncClient, owner: User, monkeypatch: pytest.MonkeyPatch) -> Buy:
        """Buy through our own checkout, with Stripe's side of it replaced."""
        monkeypatch.setattr(settings, "stripe_webhook_secret", PRIVATE_SECRET)
        monkeypatch.setattr(settings, "stripe_api_key", "sk_only_used_in_tests")
        sold: dict = {}

        def create(**order) -> SimpleNamespace:
            sold.update(order)
            return SimpleNamespace(id="cs_1", url="https://stripe.test/pay")

        monkeypatch.setattr(stripe.checkout.Session, "create", create)

        async def buy(billing_cycle: str = "monthly") -> str:
            started = await client.post(
                "/api/v1/payment/create-checkout-session",
                json={"billing_cycle": billing_cycle, "success_url": "x", "cancel_url": "x"},
                headers=auth_headers(owner),
            )
            assert started.status_code == 200
            checkout = {
                "id": "cs_1",
                "metadata": sold["metadata"],
                "payment_status": "paid",
                "subscription": "sub_1",
            }
            paid = await _send_event(client, "checkout.session.completed", checkout)
            assert paid.status_code == 200

            licenses = await client.get(
                f"/api/v1/users/{owner.username}/licenses", headers=auth_headers(owner)
            )
            key = licenses.json()[0]["license_key"]
            activated = await client.post(
                "/api/v1/licenses/activate",
                json={"license_key": key, "device_fingerprint": "laptop"},
            )
            assert activated.json()["success"] is True
            return key

        return buy

    async def _let_it_run_out(self, session: AsyncSession) -> None:
        license_ = await _license_for(session, "cs_1")
        license_.expiry_date = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(hours=1)
        await session.commit()

    @pytest.mark.parametrize("billing_cycle, days", [("monthly", 31), ("annual", 366)])
    async def test_license_lasts_for_the_period_that_was_bought(
        self, client: AsyncClient, buy: Buy, billing_cycle: str, days: int
    ) -> None:
        license_ = await _validate(client, await buy(billing_cycle))

        # The current day has already begun, so it is not counted.
        assert license_["days_remaining"] == days + settings.renewal_grace_days - 1

    async def test_renewal_extends_the_license_and_no_other(
        self, client: AsyncClient, test_session: AsyncSession, buy: Buy
    ) -> None:
        key = await buy()
        await _send_paid_event(client, "cs_other", PRIVATE_SECRET)
        next_period_end = datetime.now(timezone.utc) + timedelta(days=61)

        response = await _send_event(client, "invoice.paid", _invoice(next_period_end))

        assert response.status_code == 200
        days_left = (await _validate(client, key))["days_remaining"]
        assert days_left == 61 + settings.renewal_grace_days - 1
        assert (await _license_for(test_session, "cs_other")).expiry_date is None

    async def test_renewal_in_the_older_event_format_extends_the_license(
        self, client: AsyncClient, buy: Buy
    ) -> None:
        key = await buy()
        invoice = _invoice(datetime.now(timezone.utc) + timedelta(days=61))
        del invoice["parent"]
        invoice["subscription"] = "sub_1"

        await _send_event(client, "invoice.paid", invoice)

        days_left = (await _validate(client, key))["days_remaining"]
        assert days_left == 61 + settings.renewal_grace_days - 1

    async def test_late_renewal_revives_an_expired_license(
        self, client: AsyncClient, test_session: AsyncSession, buy: Buy
    ) -> None:
        key = await buy()
        await self._let_it_run_out(test_session)
        assert (await _validate(client, key))["valid"] is False

        await _send_event(
            client, "invoice.paid", _invoice(datetime.now(timezone.utc) + timedelta(days=31))
        )

        assert (await _validate(client, key))["valid"] is True

    async def test_renewal_reaches_a_replaced_key(
        self, client: AsyncClient, test_session: AsyncSession, buy: Buy, owner: User
    ) -> None:
        old_key = await buy()
        replaced = await client.post(
            "/api/v1/licenses/regenerate", json={"license_key": old_key}, headers=auth_headers(owner)
        )
        new_key = replaced.json()["new_license_key"]

        await _send_event(
            client, "invoice.paid", _invoice(datetime.now(timezone.utc) + timedelta(days=61))
        )

        renewed = await _validate(client, new_key)
        assert renewed["days_remaining"] == 61 + settings.renewal_grace_days - 1
        assert (await _validate(client, old_key))["valid"] is False

    async def test_old_report_does_not_shorten_the_license(self, client: AsyncClient, buy: Buy) -> None:
        key = await buy()
        now = datetime.now(timezone.utc)

        for days in (61, 31):
            await _send_event(client, "invoice.paid", _invoice(now + timedelta(days=days)))

        days_left = (await _validate(client, key))["days_remaining"]
        assert days_left == 61 + settings.renewal_grace_days - 1

    async def test_renewal_does_not_bring_back_a_revoked_license(
        self, client: AsyncClient, buy: Buy
    ) -> None:
        key = await buy()
        await client.post(
            "/api/v1/licenses/revoke", json={"license_key": key}, headers=ADMIN_HEADERS
        )

        await _send_event(
            client, "invoice.paid", _invoice(datetime.now(timezone.utc) + timedelta(days=61))
        )

        validated = await _validate(client, key)
        assert (validated["valid"], validated["status"]) == (False, "revoked")

    async def test_first_invoice_may_arrive_before_its_checkout(
        self, client: AsyncClient, buy: Buy
    ) -> None:
        first = _invoice(datetime.now(timezone.utc) + timedelta(days=365), reason="subscription_create")

        response = await _send_event(client, "invoice.paid", first)

        assert response.status_code == 200
        assert (await _validate(client, await buy("annual")))["days_remaining"] >= 365

    @pytest.mark.parametrize("subscription", ["sub_of_another_product", None])
    async def test_invoice_for_something_else_changes_nothing(
        self, client: AsyncClient, buy: Buy, subscription: str | None
    ) -> None:
        key = await buy()
        before = await _validate(client, key)
        invoice = _invoice(datetime.now(timezone.utc) + timedelta(days=400), subscription)
        if subscription is None:
            invoice["parent"] = None

        response = await _send_event(client, "invoice.paid", invoice)

        assert response.status_code == 200
        assert await _validate(client, key) == before

    async def test_nobody_is_asked_to_renew_before_the_renewal_is_due(
        self, client: AsyncClient, test_session: AsyncSession, buy: Buy
    ) -> None:
        """Stripe charges about an hour after a period ends. Until then the owner has nothing to do."""
        key = await buy()
        await self._let_it_run_out(test_session)
        two_hours_ago = datetime.now(timezone.utc) - timedelta(hours=2)

        await _send_event(client, "invoice.paid", _invoice(two_hours_ago))

        assert (await _validate(client, key))["trial_state"] == "active"

    async def test_unpaid_checkout_gets_its_license_once_the_money_arrives(
        self, client: AsyncClient, test_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(settings, "stripe_webhook_secret", PRIVATE_SECRET)
        checkout = {"id": "cs_bank", "metadata": {}, "payment_status": "unpaid"}

        await _send_event(client, "checkout.session.completed", checkout)
        assert await _count_licenses(test_session, "cs_bank") == 0

        checkout["payment_status"] = "paid"
        await _send_event(client, "checkout.session.async_payment_succeeded", checkout)
        assert await _count_licenses(test_session, "cs_bank") == 1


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
