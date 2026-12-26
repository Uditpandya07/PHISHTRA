"""Stripe Payment Webhook Integration.

Privacy invariant:
  - Raw card numbers, CVVs, or full payment credentials MUST NEVER be stored.
  - All card handling is delegated to the payment gateway (Stripe).
"""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel
from sqlalchemy import or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

import stripe

from src.database import get_session
from src.models import License, ProcessedPayment
from src.routes.users import get_current_user
from src.schemas import PLAN_MAX_DEVICES, PlanTier, ProductTier
from src.config import is_placeholder, settings


logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/payment", tags=["payment"])

stripe.api_key = settings.stripe_api_key

# Length of the first period. A paid checkout does not say when that period ends.
_PERIODS = {"month": timedelta(days=31), "year": timedelta(days=366)}


class CheckoutSessionRequest(BaseModel):
    plan_tier: str = "pro_shield"
    billing_cycle: str = "annual"
    success_url: str
    cancel_url: str


@router.post(
    "/create-checkout-session",
    status_code=status.HTTP_200_OK,
    summary="Create a Stripe Checkout session for Pro Shield",
)
async def create_checkout_session(
    req: CheckoutSessionRequest,
    current_user=Depends(get_current_user),
) -> dict[str, str]:
    api_key = (settings.stripe_api_key or "").strip()
    if not api_key or api_key == "sk_test_...":
        raise HTTPException(
            status_code=503,
            detail="Online Stripe checkout is not configured yet. Contact support to request a Pro Shield license.",
        )

    stripe.api_key = api_key
    is_annual = req.billing_cycle == "annual"
    unit_amount = 5988 if is_annual else 699  # $4.99/mo billed annually ($59.88) or $6.99/mo
    interval = "year" if is_annual else "month"

    try:
        checkout_session = stripe.checkout.Session.create(
            mode="subscription",
            customer_email=current_user.email or current_user.username,
            line_items=[
                {
                    "price_data": {
                        "currency": "usd",
                        "product_data": {
                            "name": "Phishtra Pro Shield (Up to 5 Devices)",
                            "description": "Multi-device license with custom domain allowlist/blocklist.",
                        },
                        "unit_amount": unit_amount,
                        "recurring": {"interval": interval},
                    },
                    "quantity": 1,
                }
            ],
            metadata={
                "product_tier": "browser",
                "plan_tier": "pro_shield",
                "username": current_user.username,
                "billing_interval": interval,
            },
            success_url=req.success_url,
            cancel_url=req.cancel_url,
        )
        return {"checkout_url": checkout_session.url or "", "session_id": checkout_session.id}
    except Exception as exc:
        logger.exception("Stripe checkout session creation failed")
        raise HTTPException(status_code=502, detail=f"Payment gateway error: {exc}") from exc


async def _needs_license(session: AsyncSession, txn_id: str, subscription_id: str | None) -> bool:
    """Record this payment. Return False if it already has its license.

    The record is saved together with the license, so that only one of several reports can issue
    it, even if they arrive at the same moment, and so that a failed one can be repeated.
    """
    session.add(ProcessedPayment(txn_id=txn_id, subscription_id=subscription_id))
    try:
        await session.flush()
    except IntegrityError:
        await session.rollback()
        return False
    # Issued by hand, or before payments were recorded.
    existing = select(License.id).where(License.payment_txn_id == txn_id).limit(1)
    return await session.scalar(existing) is None


async def _cover_period(session: AsyncSession, txn_id: str, period_end: datetime) -> None:
    """Let the license of a payment last until the end of a paid period, plus the grace days.

    Never shortens it, because Stripe may report payments late, twice or out of order.
    """
    expiry = (period_end + timedelta(days=settings.renewal_grace_days)).replace(tzinfo=None)
    await session.execute(
        update(License)
        .where(License.payment_txn_id == txn_id)
        .where(or_(License.expiry_date.is_(None), License.expiry_date < expiry))
        .values(expiry_date=expiry)
    )


async def _renew_license(session: AsyncSession, invoice: dict) -> None:
    """Extend the license of a subscription that was paid for another period."""
    # Stripe's API versions from March 2025 on keep the subscription under "parent".
    parent = invoice.get("parent") or {}
    details = parent.get("subscription_details") or {}
    subscription_id = invoice.get("subscription") or details.get("subscription")
    if not subscription_id:
        return

    txn_id = await session.scalar(
        select(ProcessedPayment.txn_id).where(ProcessedPayment.subscription_id == subscription_id)
    )
    if txn_id is None:
        # The first invoice may arrive before its checkout, which covers the first period itself.
        if invoice.get("billing_reason") != "subscription_create":
            logger.warning("Renewal paid, but no license is linked to it: %s", subscription_id)
        return

    period_end = max(line["period"]["end"] for line in invoice["lines"]["data"])
    await _cover_period(session, txn_id, datetime.fromtimestamp(period_end, timezone.utc))
    logger.info("License renewed: subscription=%s txn=%s", subscription_id, txn_id)


@router.post(
    "/webhook",
    status_code=status.HTTP_200_OK,
    summary="Stripe payment webhook",
    description=(
        "Endpoint for Stripe payment gateway webhooks. "
        "Verifies the Stripe-Signature to guarantee authenticity. "
        "Issues a license for a paid checkout, and extends it when a renewal is paid."
    ),
)
async def payment_webhook(
    request: Request,
    session: AsyncSession = Depends(get_session),
) -> dict[str, str]:
    """Handle Stripe webhook notification."""
    # Anyone can sign events with a public secret. Stripe retries after a 503, so a real
    # payment is not lost if the secret is set soon after.
    if is_placeholder(settings.stripe_webhook_secret) and not settings.is_development:
        logger.error("Refused a payment event: PG_LICENSING_STRIPE_WEBHOOK_SECRET is not set")
        raise HTTPException(status_code=503, detail="Payment webhook is not configured")

    payload = await request.body()
    sig_header = request.headers.get("Stripe-Signature")

    if not sig_header:
        logger.warning("Missing Stripe-Signature header")
        raise HTTPException(status_code=400, detail="Missing signature header")

    try:
        event = stripe.Webhook.construct_event(
            payload, sig_header, settings.stripe_webhook_secret
        )
    except ValueError:
        logger.warning("Invalid Stripe webhook payload")
        raise HTTPException(status_code=400, detail="Invalid payload")
    except stripe.error.SignatureVerificationError:
        logger.warning("Invalid Stripe webhook signature")
        raise HTTPException(status_code=400, detail="Invalid signature")

    logger.info("Received Stripe webhook event: %s", event["type"])

    session_obj = event["data"]["object"]
    if hasattr(session_obj, "to_dict"):
        session_obj = session_obj.to_dict()  # recent Stripe versions return objects without .get()

    if event["type"] == "invoice.paid":
        await _renew_license(session, session_obj)

    elif event["type"] in ("checkout.session.completed", "checkout.session.async_payment_succeeded"):
        txn_id = session_obj.get("id")
        if session_obj.get("payment_status") == "unpaid":
            # A bank debit, for example. Stripe reports this checkout again once it is paid.
            logger.info("Checkout %s is not paid yet; no license issued", txn_id)
            return {"status": "success"}

        metadata = session_obj.get("metadata", {})
        tier_str = metadata.get("product_tier", "browser")
        plan_str = metadata.get("plan_tier", "pro_shield")
        owner_username = metadata.get("username") or session_obj.get("customer_email")
        try:
            tier = ProductTier(tier_str)
        except ValueError:
            tier = ProductTier.browser
        try:
            plan = PlanTier(plan_str)
        except ValueError:
            plan = PlanTier.pro_shield

        from src.services.license_service import generate_license
        from src.schemas import GenerateLicenseRequest
        
        try:
            if await _needs_license(session, txn_id, session_obj.get("subscription")):
                req = GenerateLicenseRequest(
                    product_tier=tier,
                    plan_tier=plan,
                    max_devices=PLAN_MAX_DEVICES[plan],
                    username=owner_username,
                    payment_txn_id=txn_id,
                )
                result = await generate_license(req, session)
                logger.info(
                    "License generated from Stripe webhook: key=%s txn=%s tier=%s",
                    result.license_key,
                    txn_id,
                    tier,
                )
            else:
                logger.info("Payment %s already has its license", txn_id)

            if period := _PERIODS.get(metadata.get("billing_interval")):
                paid_at = datetime.fromtimestamp(event["created"], timezone.utc)
                await _cover_period(session, txn_id, paid_at + period)
            await session.commit()
        except Exception:
            logger.exception("Failed to generate license from Stripe webhook: txn=%s", txn_id)
            await session.rollback()
            raise HTTPException(status_code=500, detail="License generation failed")

    return {"status": "success"}


@router.get(
    "/config",
    status_code=status.HTTP_200_OK,
    summary="Payment provider configuration status",
)
async def payment_config() -> dict[str, str]:
    """Return payment configuration."""
    return {
        "provider": "stripe",
        "environment": "live" if "sk_live" in settings.stripe_api_key else "test",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
