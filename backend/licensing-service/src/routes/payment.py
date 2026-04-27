"""Payment provider webhook stub and integration point.

Privacy invariant:
  - Raw card numbers, CVVs, or full payment credentials MUST NEVER be stored.
  - All card handling is delegated to the payment gateway.
  - This stub exists for testing the full activation flow without a real
    payment provider connected.

Integration guide:
  Replace the stub handler with your payment gateway's webhook verification
  (e.g. Razorpay webhook signature validation, Stripe webhook secret).
  See ``docs/licensing/PAYMENT_INTEGRATION.md`` for details.
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from src.database import get_session
from src.schemas import ProductTier


logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/payment", tags=["payment"])


# ── Stub schemas ───────────────────────────────────────────────────────────


class PaymentWebhookPayload(BaseModel):
    """Shape of the stub payment webhook payload.

    Replace with your payment gateway's actual webhook schema.
    """

    txn_id: str
    status: str = "completed"
    product_tier: ProductTier = ProductTier.browser
    email: str | None = None
    metadata: dict[str, Any] = {}


class PaymentWebhookResponse(BaseModel):
    """Acknowledgment sent back to the payment gateway."""

    received: bool
    txn_id: str
    message: str = "Payment notification received (stub)"


# ── Stub webhook handler ───────────────────────────────────────────────────


@router.post(
    "/webhook",
    response_model=PaymentWebhookResponse,
    status_code=status.HTTP_200_OK,
    summary="Payment provider callback (stub)",
    description=(
        "Stub endpoint for payment gateway webhooks. "
        "In production, replace this handler with real webhook verification "
        "(signature validation, idempotency keys, etc.). "
        "This endpoint never stores raw payment credentials."
    ),
)
async def payment_webhook(
    request: Request,
    payload: PaymentWebhookPayload,
    session: AsyncSession = Depends(get_session),
) -> PaymentWebhookResponse:
    """Handle payment webhook notification (stub implementation).

    Real implementation must:
      1. Verify the webhook signature using the gateway's public key / secret.
      2. Implement idempotency via ``txn_id`` deduplication.
      3. Call ``generate_license()`` with the ``payment_txn_id`` set.
      4. Log the payment event (without storing raw payment credentials).
    """
    logger.info(
        "Payment webhook received: txn=%s status=%s tier=%s",
        payload.txn_id,
        payload.status,
        payload.product_tier,
    )

    if payload.status != "completed":
        logger.warning("Payment not completed: txn=%s status=%s", payload.txn_id, payload.status)
        return PaymentWebhookResponse(
            received=True,
            txn_id=payload.txn_id,
            message="Payment notification received but status is not 'completed'; no action taken",
        )

    # ── Generate license from payment ───────────────────────────────────
    #
    # This integration point processes a successful payment webhook by
    # generating a new license key tied to the payment transaction.
    #
    # Privacy: Only payment_txn_id and product_tier are used for generation.
    # No scanned URLs, browsing history, or user messages are processed.
    #
    # For production, the following should be added:
    #   1. Webhook signature verification (HMAC).
    #   2. Idempotency via txn_id deduplication.
    #   3. Email ↔ txn_id mapping for regeneration lookup.
    #
    # ────────────────────────────────────────────────────────────────────

    from src.services.license_service import generate_license
    from src.schemas import GenerateLicenseRequest

    try:
        req = GenerateLicenseRequest(
            product_tier=payload.product_tier,
            payment_txn_id=payload.txn_id,
        )
        result = await generate_license(req, session)
        await session.commit()
        logger.info(
            "License generated from payment webhook: key=%s txn=%s tier=%s",
            result.license_key,
            payload.txn_id,
            payload.product_tier,
        )
    except Exception:
        logger.exception(
            "Failed to generate license from payment webhook: txn=%s", payload.txn_id
        )
        await session.rollback()
        raise

    return PaymentWebhookResponse(
        received=True,
        txn_id=payload.txn_id,
        message=(
            "Payment notification received and processed. "
            "License key generated successfully."
        ),
    )


@router.get(
    "/config",
    status_code=status.HTTP_200_OK,
    summary="Payment provider configuration status",
    description=(
        "Returns the current payment integration status. "
        "In production, this would return the configured provider name "
        "(e.g. razorpay, stripe) and environment (test/live)."
    ),
)
async def payment_config() -> dict[str, str]:
    """Return stub payment configuration."""
    return {
        "provider": "stub",
        "environment": "test",
        "integration_status": "stub — replace with real payment gateway",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
