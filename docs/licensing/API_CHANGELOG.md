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

### v0.1.1 (May 2, 2026)

Added `notes` field to license data model for tester management.

#### Changes

- **`POST /api/v1/licenses/generate`**: Added optional `notes` field (max 1024 chars) to request body for recording tester info, admin comments, etc.
- **`GET /api/v1/licenses`**: `LicenseResponse` now includes `notes` field in response.
- **Migration**: Added `002_add_notes_to_licenses.sql` — adds `notes TEXT` column to `licenses` table.
- **CLI scripts**: `create_tester_license.py` now sends `--notes` parameter; `list_testers.py` displays notes column.

### v0.2.0 (May 2, 2026)

Added server-side trial enforcement endpoints with JWT-based trial tokens.

#### New Endpoints

| Method | Path | Description |
|---|---|---|
| POST | `/api/v1/trials/start` | Start a 30-day free trial (rate-limited: 10/min) |
| POST | `/api/v1/trials/validate` | Validate a trial token (rate-limited: 30/min) |

#### New Data Model

- `trials` table with columns: `id`, `device_fingerprint_hash`, `trial_start_date`, `trial_end_date`, `created_at`, `updated_at`
- Migration: `003_create_trials_table.sql`
- `Trial` ORM model in `models.py` with `is_expired()`, `days_remaining()`, `compute_trial_end()` methods

#### Trial Flow

1. Client calls `POST /api/v1/trials/start` with device fingerprint
2. Server creates/returns existing trial record and returns a signed JWT token
3. Client stores the JWT token locally
4. On subsequent launches, client calls `POST /api/v1/trials/validate` with the token
5. Server verifies JWT signature, device fingerprint match, and trial expiry
6. Returns `trial_active` or `trial_expired` state with days remaining

#### Security

- Trial tokens are signed JWT (HS256) using `PG_LICENSING_SECRET_KEY`
- Token payload includes: `device_fingerprint_hash`, `trial_start`, `trial_end`, `iat`, `exp`
- Tokens are short-lived (1 hour) — clients must re-validate periodically
- Device fingerprints are SHA-256 hashed before storage
- Rate limiting: 10 req/min on start, 30 req/min on validate
- Audit logging for all trial state changes (`trial.started`, `trial.validated`, `trial.validation_failed`)

### v0.2.1 (May 2, 2026)

Added `state` computed field to validate and activate responses for browser extension compatibility.

#### Changes

- **`POST /api/v1/licenses/validate`**: `ValidateLicenseResponse` now includes `state` (string) and `trial_state` (TrialState enum) fields. The `state` field mirrors `trial_state.value` for backward compatibility with the browser extension's `LicenseValidationResult` interface.
- **`POST /api/v1/licenses/activate`**: `ActivateLicenseResponse` now includes `state` (string) and `trial_state` (TrialState enum) fields. The `state` field mirrors `trial_state.value` for backward compatibility with the browser extension's `ActivationResult` interface.
- **New enum**: Added `TrialState` enum to `api-spec.yaml` with values: `active`, `expiring_soon`, `expired`, `locked`, `unactivated`.
- **Backend**: `ValidateLicenseResponse` and `ActivateLicenseResponse` Pydantic schemas now use `@computed_field` to expose `state` as a serialized JSON field derived from `trial_state`.

#### Rationale

The browser extension's `license-client.ts` calls `apiPost<LicenseValidationResult>` and `apiPost<ActivationResult>` which expect a `state` field (string). Previously the backend only returned `trial_state` (enum) and `status` (LicenseStatus), causing the extension to receive `state: undefined` at runtime. This fix ensures the JSON response includes the `state` field that the extension's TypeScript interfaces expect.

### Known Limitations

- Payment integration is a stub — `payment_txn_id` is accepted but not validated against a real gateway
- Email-based lookup for regeneration is a simplified stub
- No webhook HMAC verification yet
- License pricing model TBD
