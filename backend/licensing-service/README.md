# PhishGuard Licensing Service

Cloud-based licensing control portal for PhishGuard AI anti-phishing products.

**Scope:** License key generation, validation, device binding, 30-day trial enforcement, key regeneration, payment integration, and admin control portal.

**Status:** Shell placeholder for Sprint 6.5.

## Expected Integration Points

| Integration | Status | Notes |
|---|---|---|
| Key generation API | Planned | `POST /api/v1/licenses/generate` |
| Key validation API | Planned | `POST /api/v1/licenses/validate` |
| Device binding | Planned | First-activation fingerprint lock |
| Key regeneration | Planned | Email-based rekey with limit |
| 30-day trial enforcement | Planned | Server-side expiry tracking |
| Admin control portal | Planned | Web UI for viewing/revoking keys |
| Payment gateway | Deferred | Razorpay/Stripe integration stubbed |

## Privacy Rule

This service handles **only** license metadata (license IDs, device fingerprints, activation timestamps). **No scanned URLs, browsing history, or user message data** are ever sent to or stored by this service.

## No Telemetry Rule

This service must not include telemetry, analytics, crash-reporting, ad attribution, or external URL-scoring SDKs.
