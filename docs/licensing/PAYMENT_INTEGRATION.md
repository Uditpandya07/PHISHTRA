# Payment Integration Guide

**Version:** 1.0 (Stub)  
**Last Updated:** April 27, 2026  
**Status:** Placeholder — real payment gateway integration deferred

---

## 1. Current Status

As of Sprint 6.5, payment integration is implemented as a **stub**:

- The `POST /api/v1/payment/webhook` endpoint accepts payment notifications but does not validate them against a real gateway.
- The `payment_txn_id` field on license generation is optional and stored as-is without verification.
- No actual payment processing occurs — licenses are generated as `active` regardless of payment input.

This is by design for development and testing. Real payment provider integration is planned for a later sprint.

---

## 2. Integration Points

### 2.1 Client-Side Purchase

The in-app purchase flow (built in Sprint 6.75) should:

1. Collect user details (name, email, product tier)
2. Open the payment gateway checkout page in a browser/webview
3. On successful payment, the gateway redirects to a callback URL with a transaction ID
4. The app calls `POST /api/v1/licenses/generate` with the transaction ID
5. The app displays the generated license key to the user

### 2.2 Server-Side Webhook

The payment gateway should POST to:

```
POST /api/v1/payment/webhook
```

The webhook endpoint:

- Receives payment confirmation data
- Verifies the signature (HMAC or similar)
- Calls the license generation flow
- Returns 200 OK to the gateway

---

## 3. Gateway Recommendations

### Primary: Razorpay (India-First)

| Feature | Support |
|---|---|
| Payment links | ✓ — for portal purchases |
| Subscription API | TBD — for recurring licensing |
| Webhooks | ✓ — payment.success, payment.failed |
| Refund API | ✓ |
| Currency | INR (primary), USD |

### Secondary: Stripe (Global)

| Feature | Support |
|---|---|
| Checkout Session | ✓ |
| Webhooks | ✓ |
| Customer portal | ✓ — for self-service |
| 3D Secure | ✓ |

---

## 4. Integration Steps (Future Sprint)

1. Add payment provider SDK to `requirements.txt` / `package.json`
2. Configure webhook secret in environment variables
3. Implement HMAC verification in `routes/payment.py`
4. Add webhook event handling:
   - `payment.success` → generate license
   - `payment.failed` → log and alert
   - `payment.refunded` → revoke license
5. Add idempotency key support for webhook retries
6. Add payment link generation endpoint for admin portal
7. Write integration tests using gateway sandbox accounts

---

## 5. Security Rules

- **RULE-P6:** Raw card numbers, CVVs, or full payment credentials MUST NEVER be stored.
- Payment integration MUST delegate all card handling to the payment gateway (PCI-DSS compliance).
- Only payment transaction IDs and status are stored in the licensing database.
- Webhook endpoints MUST verify signatures before processing.
- Failed payment events MUST not generate license keys.

---

## 6. Testing with Stub

The stub endpoint accepts any JSON body with a `txn_id` field:

```json
{
    "txn_id": "test_txn_12345",
    "status": "completed",
    "amount": 499,
    "currency": "INR",
    "product_tier": "browser"
}
```

To test the full flow:

```bash
# 1. Simulate payment webhook
curl -X POST http://localhost:8080/api/v1/payment/webhook \
  -H "Content-Type: application/json" \
  -d '{"txn_id": "test_txn_12345", "status": "completed", "product_tier": "browser"}'

# 2. Generate a license (should still work independently)
curl -X POST http://localhost:8080/api/v1/licenses/generate \
  -H "Content-Type: application/json" \
  -H "X-Admin-Key: dev-admin-key" \
  -d '{"product_tier": "browser"}'
```

---

## 7. Environment Configuration

When real payment integration is added, the following environment variables will be needed:

| Variable | Description |
|---|---|
| `PG_PAYMENT_PROVIDER` | `razorpay` or `stripe` |
| `PG_RAZORPAY_KEY_ID` | Razorpay API key |
| `PG_RAZORPAY_KEY_SECRET` | Razorpay API secret |
| `PG_RAZORPAY_WEBHOOK_SECRET` | Razorpay webhook signing secret |
| `PG_LICENSING_STRIPE_API_KEY` | Stripe secret key |
| `PG_LICENSING_STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret |
| `PG_PAYMENT_CALLBACK_URL` | Public URL for payment redirect |

Currently, all payment configuration is optional and defaults to stub mode.
