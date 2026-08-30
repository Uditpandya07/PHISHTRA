"""Stripe Payment Webhook Integration.

Privacy invariant:
  - Raw card numbers, CVVs, or full payment credentials MUST NEVER be stored.
  - All card handling is delegated to the payment gateway (Stripe).
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

import stripe

from src.database import get_session
from src.schemas import ProductTier
from src.config import settings


logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/payment", tags=["payment"])

stripe.api_key = settings.stripe_api_key


@router.post(
    "/webhook",
    status_code=status.HTTP_200_OK,
    summary="Stripe payment webhook",
    description=(
        "Endpoint for Stripe payment gateway webhooks. "
        "Verifies the Stripe-Signature to guarantee authenticity. "
        "Upon successful checkout.session.completed, generates a license."
    ),
)
async def payment_webhook(
    request: Request,
    session: AsyncSession = Depends(get_session),
) -> dict[str, str]:
    """Handle Stripe webhook notification."""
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

    if event["type"] == "checkout.session.completed":
        session_obj = event["data"]["object"]
        txn_id = session_obj.get("id")
        
        metadata = session_obj.get("metadata", {})
        tier_str = metadata.get("product_tier", "browser")
        try:
            tier = ProductTier(tier_str)
        except ValueError:
            tier = ProductTier.browser

        from src.services.license_service import generate_license
        from src.schemas import GenerateLicenseRequest
        
        try:
            req = GenerateLicenseRequest(
                product_tier=tier,
                payment_txn_id=txn_id,
            )
            result = await generate_license(req, session)
            await session.commit()
            logger.info(
                "License generated from Stripe webhook: key=%s txn=%s tier=%s",
                result.license_key,
                txn_id,
                tier,
            )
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
