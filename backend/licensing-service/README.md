# Phishtra Licensing Service

Cloud-based licensing control portal for Phishtra anti-phishing products.

**Tech stack:** Python 3.13+, FastAPI, SQLAlchemy (async), PostgreSQL (asyncpg), Docker Compose.

**Scope:** License key generation, validation, device binding, 30-day trial enforcement, key regeneration, payment integration, and admin control portal.

---

## Quick Start (Local Development)

### Prerequisites

- Python 3.13+
- PostgreSQL (optional — SQLite works for development)

### Setup

```bash
# Clone and navigate to the service directory
cd backend/licensing-service

# Create virtual environment
python -m venv .venv
.venv\Scripts\activate   # Windows
# source .venv/bin/activate  # Linux/macOS

# Install dependencies
pip install -r requirements.txt

# On a development machine only, create a .env file here containing this line;
# it lets the service start with placeholder secrets:
#   PG_LICENSING_ENVIRONMENT=development

# Run tests
pytest -v

# Start the server
uvicorn src.main:app --reload --port 8080
```

### Docker

```bash
# Local development, with placeholder secrets
docker compose -f docker/docker-compose.dev.yml up --build

# Production: set PG_LICENSING_SECRET_KEY and PG_LICENSING_ADMIN_API_KEY first
docker-compose up --build
```

The API will be available at `http://localhost:8080`.  
Interactive docs at `http://localhost:8080/docs`.

---

## Project Structure

```
backend/licensing-service/
├── src/
│   ├── __init__.py              # Package init
│   ├── main.py                  # FastAPI app entry point
│   ├── config.py                # Pydantic settings (env-based config)
│   ├── database.py              # Async SQLAlchemy engine + session
│   ├── models.py                # ORM models (licenses table)
│   ├── schemas.py               # Pydantic request/response schemas
│   ├── routes/
│   │   ├── __init__.py
│   │   ├── health.py            # GET /health endpoint
│   │   └── licenses.py          # License CRUD route handlers
│   └── services/
│       ├── __init__.py
│       └── license_service.py   # License business logic
├── tests/
│   ├── __init__.py
│   ├── conftest.py              # Test fixtures (async client + DB)
│   ├── test_health.py           # Health endpoint tests
│   └── test_licenses.py         # License API tests (20 test cases)
├── migrations/                  # Database migration files
│   └── 001_create_licenses.sql  # Initial schema
├── docker-compose.yml           # API + PostgreSQL
├── Dockerfile                   # Production build
├── requirements.txt             # Python dependencies
├── pytest.ini                   # Pytest configuration
├── .env.example                 # Environment variable template
├── TECH_STACK_DECISION.md       # Why Python/FastAPI
└── README.md                    # This file
```

---

## API Endpoints

All license endpoints are prefixed with `/api/v1/licenses`.

| Endpoint | Method | Purpose |
|---|---|---|
| `/health` | GET | Health check |
| `/api/v1/licenses/generate` | POST | Generate new license key |
| `/api/v1/licenses/validate` | POST | Validate key + device fingerprint |
| `/api/v1/licenses/activate` | POST | First-time device binding |
| `/api/v1/licenses/regenerate` | POST | Owner: replace a license key |
| `/api/v1/licenses/revoke` | POST | Admin: revoke a key |
| `/api/v1/licenses` | GET | Admin: list/search licenses |

### Health Check

```
GET /health

Response 200:
{
  "status": "healthy",
  "service": "phishtra-licensing",
  "version": "0.1.0"
}
```

### Generate License

```
POST /api/v1/licenses/generate
Content-Type: application/json

Request:
{
  "product_tier": "browser",      // required: browser, android, desktop, ios
  "payment_txn_id": "txn_..."     // optional: payment gateway reference
}

Response 200:
{
  "license_key": "a1b2c3d4-...-uuid",
  "product_tier": "browser",
  "status": "active"
}
```

### Validate License

```
POST /api/v1/licenses/validate
Content-Type: application/json

Request:
{
  "license_key": "uuid-here",
  "device_fingerprint": "hashed-device-id"
}

Response 200 (valid):
{
  "valid": true,
  "status": "active",
  "product_tier": "browser",
  "days_remaining": 28,
  "message": "License is valid"
}

Response 200 (invalid — expired, revoked, mismatched):
{
  "valid": false,
  "status": "expired|revoked|regenerated",
  "message": "License has expired|...|..."
}
```

### Activate License (Device Binding)

```
POST /api/v1/licenses/activate
Content-Type: application/json

Request:
{
  "license_key": "uuid-here",
  "device_fingerprint": "hashed-device-id",
  "device_name": "My Laptop"      // optional, human-readable label
}

Response 200 (first activation):
{
  "success": true,
  "license_key": "uuid-here",
  "product_tier": "browser",
  "status": "active",
  "days_remaining": 30,
  "message": "License activated successfully"
}

Response 200 (device mismatch):
{
  "success": false,
  "message": "Device mismatch — this license is already bound to another device"
}
```

### Regenerate License

```
POST /api/v1/licenses/regenerate
Authorization: Bearer <access token from /api/v1/users/login>
Content-Type: application/json

Request:
{
  "license_key": "uuid-here"       // or "email", if you have only one license
}

Response 200:
{
  "success": true,
  "new_license_key": "new-uuid-here",
  "message": "License key regenerated successfully. Old key is now invalid."
}
```

### Revoke License (Admin)

```
POST /api/v1/licenses/revoke
Content-Type: application/json

Request:
{
  "license_key": "uuid-here",
  "reason": "Fraud detected"      // optional
}

Response 200:
{
  "success": true,
  "message": "License key revoked successfully"
}
```

### List Licenses (Admin)

```
GET /api/v1/licenses?skip=0&limit=100&status=active

Response 200:
[
  {
    "license_key": "uuid-here",
    "product_tier": "browser",
    "status": "active",
    "device_fingerprint_hash": null,
    "device_name": null,
    "activation_date": null,
    "expiry_date": null,
    "days_remaining": 0,
    "regeneration_count": 0,
    "regeneration_limit": 3,
    "created_at": "2026-04-27T12:00:00"
  }
]
```

---

## License Data Model

| Column | Type | Notes |
|---|---|---|
| `id` | INTEGER | Auto-increment primary key |
| `license_key` | VARCHAR(36) | UUID, unique, indexed |
| `product_tier` | VARCHAR(32) | browser, android, desktop, ios |
| `status` | VARCHAR(16) | active, expired, revoked, regenerated |
| `device_fingerprint_hash` | VARCHAR(256) | SHA-256 hash (nullable, set on activation) |
| `device_name` | VARCHAR(256) | Human-readable device label (nullable) |
| `activation_date` | DATETIME | When first activated (nullable) |
| `expiry_date` | DATETIME | End of the paid period plus the grace days if bought through Stripe, otherwise 30 days after activation (nullable) |
| `regeneration_count` | INTEGER | Number of times regenerated (default 0) |
| `regeneration_limit` | INTEGER | Max regenerations (default 3) |
| `payment_txn_id` | VARCHAR(128) | Payment gateway reference (nullable) |
| `created_at` | DATETIME | Record creation |
| `updated_at` | DATETIME | Last modification |

---

## Configuration

All configuration is via environment variables with the `PG_LICENSING_` prefix.

| Variable | Default | Description |
|---|---|---|
| `PG_LICENSING_ENVIRONMENT` | `production` | Only `development` may start with placeholder secrets |
| `PG_LICENSING_DATABASE_URL` | `postgresql+asyncpg://postgres:postgres@localhost:5432/phishtra_licensing` | Async DB connection |
| `PG_LICENSING_DATABASE_URL_SYNC` | `postgresql+psycopg2://postgres:postgres@localhost:5432/phishtra_licensing` | Sync DB connection |
| `PG_LICENSING_HOST` | `0.0.0.0` | Server bind address |
| `PG_LICENSING_PORT` | `8080` | Server port |
| `PG_LICENSING_LOG_LEVEL` | `info` | Logging level |
| `PG_LICENSING_LICENSE_EXPIRY_DAYS` | `30` | Days from activation, for licenses not bought through Stripe |
| `PG_LICENSING_RENEWAL_GRACE_DAYS` | `10` | Days a license bought through Stripe stays valid after the paid period |
| `PG_LICENSING_LICENSE_REGENERATION_LIMIT` | `3` | Max regenerations |
| `PG_LICENSING_SECRET_KEY` | placeholder, rejected outside development | API signing secret |
| `PG_LICENSING_ADMIN_API_KEY` | placeholder, rejected outside development | Admin endpoint auth |
| `PG_LICENSING_TRUSTED_PROXIES` | empty | Reverse proxies whose `X-Forwarded-For` is believed, as comma-separated IPs or CIDR ranges |
| `PG_LICENSING_SMTP_HOST` | empty | Mail server that sends one-time codes |
| `PG_LICENSING_SMTP_PORT` | `587` | Mail server port |
| `PG_LICENSING_SMTP_USER`, `PG_LICENSING_SMTP_PASSWORD` | empty | Mail server sign-in |
| `PG_LICENSING_SMTP_FROM` | the SMTP user | Sender address of those emails |
| `PG_LICENSING_STRIPE_API_KEY` | placeholder, checkout disabled | Stripe secret key |
| `PG_LICENSING_STRIPE_WEBHOOK_SECRET` | placeholder, rejected outside development | Signing secret of the Stripe webhook endpoint |

### Required on a server

Generate each secret separately, for example with `python -c "import secrets; print(secrets.token_urlsafe(48))"`. Changing `PG_LICENSING_SECRET_KEY` signs everyone out.

Behind a reverse proxy, set `PG_LICENSING_TRUSTED_PROXIES` to the address the proxy connects from, as seen by this service (for a proxy in Docker, its container network). Without it every visitor appears to come from the proxy, so they share one free trial and one rate limit: all customers together could sign in only five times a minute. List only the proxy, and don't expose the service's own port publicly. If you start uvicorn yourself instead of using the Docker image, pass `--no-proxy-headers`; otherwise uvicorn applies `X-Forwarded-For` by its own rules first.

Set the SMTP variables as well. Outside development a one-time code is only ever emailed, so without a working mail server nobody can sign up with an email address, reset a password or delete their account. These variables must be in the process environment; unlike the others, they are not read from a `.env` file.

If you sell through Stripe, set `PG_LICENSING_STRIPE_API_KEY` and `PG_LICENSING_STRIPE_WEBHOOK_SECRET`. Until the webhook secret is set, payment events are refused and paying customers get no license. In Stripe, let the webhook endpoint send these events:

- `checkout.session.completed` issues the license, valid for the month or year that was paid.
- `invoice.paid` extends it at each renewal. Without this event licenses run out although the customer keeps paying.
- `checkout.session.async_payment_succeeded` issues the license for payment methods that take days, such as bank debits.

A license stays valid for `PG_LICENSING_RENEWAL_GRACE_DAYS` after the paid period. Stripe charges for a renewal only after the old period has ended, and the apps ask people to renew once 7 days or fewer are left, so keep it at 8 or more. A refund does not end a license; revoke it in the admin portal.

---

## Development

### Running Tests

```bash
pytest -v          # 20 tests, all should pass
pytest -v --cov    # with coverage (if pytest-cov installed)
```

### Test Coverage

The test suite covers all API endpoints with **32 test cases**:

- **Generate** (4 tests): browser/desktop/android tiers, payment_txn_id, invalid tier validation
- **Validate** (4 tests): nonexistent key, unactivated key, activated key same device, device mismatch rejection
- **Activate** (4 tests): first-time activation, re-activation same device, device mismatch rejection, nonexistent key
- **Regenerate** (5 tests): creates new key and invalidates old, regenerate by license_key, nonexistent key, nonexistent email, regeneration limit enforcement
- **Revoke** (2 tests): revoke active key (verify validation fails), nonexistent key
- **Unbind Device** (9 tests): activated license unbind, clears device name, nonexistent key, revoked key, regenerated key, admin auth required, no existing binding, missing reason — covering all S6_5-T5 edge cases
- **List** (2 tests): empty list, list with data
- **Health** (2 tests): health endpoint returns metadata, CORS headers present


### Adding Migrations

Place SQL migration files in the `migrations/` directory with sequential numbering:

```sql
-- migrations/002_add_trial_extension.sql
ALTER TABLE licenses ADD COLUMN trial_extended BOOLEAN DEFAULT FALSE;
```

---

## Privacy Invariants

This service handles **only** license metadata. The following rules are enforced:

- No scanned URLs, browsing history, or user message data are ever accepted or stored.
- Device fingerprints are hashed (SHA-256) before storage — raw hardware IDs never persisted.
- Payment integration delegates all card handling to the payment gateway; no raw card data is stored.
- License state changes are audit-logged.

---

## Current Status

✅ **Sprint 6.5 — Tasks S6_5-T7 and S6_5-T8 completed.** Full licensing service with:

- FastAPI application structure
- Async SQLAlchemy ORM with PostgreSQL/SQLite support
- All REST API endpoints implemented and tested (32/32 tests passing)
- Docker Compose setup for local development (API + PostgreSQL)
- Database migration files (SQL schema + Alembic-ready)
- Pydantic request/response schemas with validation
- Device binding with SHA-256 hashed fingerprints
- 30-day expiry enforcement
- Regeneration with limit enforcement (default 3)
- Rate-limiting and auth stubbed for production hardening
- Audit logging for all license state changes

### S6_5-T7: 30-Day Free-Use Enforcement ✅

- License activates a 30-day timer on first use (via `expiry_date = now + 30 days`)
- `days_remaining()` method returns the days remaining, counting a day that has begun (0 only once expired)
- `is_expired()` check validates expiry in all validation paths
- `compute_trial_state()` derives user-facing trial state map:
  - `active`: >7 days remaining
  - `expiring_soon`: <=7 days remaining
  - `expired`: past expiry date
  - `locked`: revoked or regenerated
  - `unactivated`: key exists but never activated
- Validation endpoint returns `days_remaining` and `trial_state` in every response
- After expiry, the app must re-validate; expired licenses return `valid: false`
- Full unit test coverage for activation and validation flows

### S6_5-T8: Licensing Control Portal UI ✅

- Built as a pure HTML/CSS/JS single-page application (zero external dependencies)
- Served from `backend/licensing-service/portal/`, mounted at `/portal` via FastAPI `StaticFiles`
- **Dashboard:** Stats bar showing Total / Active / Expired / Revoked counts
- **Search & Filter:** Client-side text search + server-side status filter dropdown
- **License Table:** Paginated view (50 per page) with columns and color-coded status badges
- **Actions:**
  - 👁️ View Details — modal showing all license fields
  - ⛔ Revoke — confirmation modal with reason input, audit trail
  - 🔓 Unbind Device — reset device binding for genuine device changes (preserves expiry)
- **Security:** API key authentication via `X-Admin-Key` header, stored in `sessionStorage`
- **Documentation:** Admin portal guide at `docs/licensing/ADMIN_PORTAL_GUIDE.md`


