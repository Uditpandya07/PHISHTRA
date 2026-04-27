# Licensing API Changelog

**Project:** PhishGuard AI Licensing Service  
**Base URL:** `/api/v1/licenses`  
**Specification:** `backend/licensing-service/api-spec.yaml`

---

## v0.1.0 (April 27, 2026)

Initial release of the licensing service as part of Sprint 6.5.

### Endpoints

| Method | Path | Description |
|---|---|---|
| POST | `/api/v1/licenses/generate` | Generate a new license key (admin) |
| POST | `/api/v1/licenses/validate` | Validate a license key + device fingerprint |
| POST | `/api/v1/licenses/activate` | Activate (bind) a license to a device |
| POST | `/api/v1/licenses/regenerate` | Regenerate a forgotten license key |
| POST | `/api/v1/licenses/revoke` | Revoke a license key (admin) |
| POST | `/api/v1/licenses/unbind` | Unbind device from a license (admin) |
| GET | `/api/v1/licenses` | List licenses with pagination and filtering (admin) |
| POST | `/api/v1/payment/webhook` | Payment provider callback (stub) |
| GET | `/health` | Service health check |

### Data Model

- `licenses` table with UUID primary key
- Fields: product_tier, status, device_fingerprint_hash, device_name, activation_date, expiry_date, regeneration_count, regeneration_limit, payment_txn_id
- 30-day expiry from activation date
- Regeneration limit: 3 per purchase

### Security

- Admin endpoints require `X-Admin-Key` header
- Rate limiting on all endpoints
- Audit logging for all license state changes
- Device fingerprints hashed before storage (SHA-256)

### Known Limitations

- Payment integration is a stub — `payment_txn_id` is accepted but not validated against a real gateway
- Email-based lookup for regeneration is a simplified stub
- No webhook HMAC verification yet
- License pricing model TBD
