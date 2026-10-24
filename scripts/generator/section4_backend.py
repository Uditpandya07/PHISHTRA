# scripts/generator/section4_backend.py
"""Section 4.2: Cloud Licensing Backend."""

from .common import code_block

def generate_section4_backend() -> str:
    return f"""---

### 4.2 Cloud Licensing Backend (`backend/licensing-service/`)

The Cloud Licensing Backend is an enterprise-grade microservice authored in Python 3.13 using FastAPI and SQLAlchemy 2.0. It exposes asynchronous endpoints for product key generation, device activation, trial enforcement, key regeneration, and payment webhooks.

```
backend/licensing-service/
├── Dockerfile                  # Containerization specification
├── docker-compose.yml          # Local multi-container development environment
├── requirements.txt            # Python dependencies (fastapi, uvicorn, sqlalchemy, etc.)
├── migrations/                 # Raw SQL database migrations (001, 002, 003)
├── src/
│   ├── main.py                 # ASGI Application entry point & middleware configuration
│   ├── config.py               # Pydantic BaseSettings environment loader
│   ├── database.py             # SQLAlchemy AsyncEngine & SessionMaker factory
│   ├── models.py               # ORM entity declarations (License, Trial, User, etc.)
│   ├── schemas.py              # Pydantic request & response DTOs
│   ├── auth.py                 # JWT generation, verification & RBAC role guards
│   ├── audit.py                # Administrative audit trail logging
│   ├── rate_limit.py           # SlowAPI rate limiting configuration
│   ├── routes/                 # REST Endpoint route handlers
│   │   ├── licenses.py         # License lifecycle endpoints (/generate, /validate, /activate, etc.)
│   │   ├── trials.py           # Server-side 30-day trial enforcement (/start, /validate)
│   │   ├── auth_routes.py      # Admin login & JWT token refresh
│   │   ├── payment.py          # Stripe webhook processing & checkout completion
│   │   ├── analytics.py        # Aggregated license statistics
│   │   ├── diagnostics.py      # Health, database & filesystem verification
│   │   ├── users.py            # User registration & custom rule synchronization
│   │   ├── audit.py            # Audit log inspection endpoints
│   │   └── health.py           # Basic liveness check (/health)
│   └── services/               # Core business logic layer
│       ├── license_service.py  # License lifecycle operations & state machine
│       ├── trial_service.py    # Trial token creation, validation & tamper detection
│       └── analytics.py        # Aggregate metrics calculation
```

---

#### 4.2.1 Application Entry, Configuration & Database Engine
- **File Path**: `src/main.py`, `src/config.py`, `src/database.py`
- **Purpose**: Initializes the FastAPI ASGI application, registers CORS and SlowAPI rate limiting middlewares, binds lifecycle event handlers (`lifespan`), and constructs the SQLAlchemy async session pool.
- **Key Responsibilities**:
  - `lifespan`: Startup handler that initializes the database engine via `init_db()`.
  - Rate Limiting: Mounts `SlowAPIMiddleware` with IP-based throttling to defend against brute-force attacks.
  - Global Exception Handler: Intercepts unhandled server exceptions, logs tracebacks, and returns standardized `500` JSON responses without leaking internal stack traces.

##### Full Source Code Injection: `backend/licensing-service/src/config.py`
{code_block("backend/licensing-service/src/config.py", "python")}

##### Full Source Code Injection: `backend/licensing-service/src/database.py`
{code_block("backend/licensing-service/src/database.py", "python")}

##### Full Source Code Injection: `backend/licensing-service/src/main.py`
{code_block("backend/licensing-service/src/main.py", "python")}

---

#### 4.2.2 ORM Models & Schemas
- **File Path**: `src/models.py`, `src/schemas.py`
- **Purpose**: Defines database table structures and Pydantic validation contracts.
- **Privacy Invariant**: Strictly enforces that no browsing URLs, user messages, or unhashed hardware serials can be persisted.

##### Full Source Code Injection: `backend/licensing-service/src/models.py`
{code_block("backend/licensing-service/src/models.py", "python")}

##### Full Source Code Injection: `backend/licensing-service/src/schemas.py`
{code_block("backend/licensing-service/src/schemas.py", "python")}

---

#### 4.2.3 Core Domain Services
- **File Path**: `src/services/license_service.py`, `src/services/trial_service.py`
- **Purpose**: Houses core business logic for license state transitions, key generation, regeneration rate limits, device unbinding, and signed JWT trial validation.

##### Full Source Code Injection: `backend/licensing-service/src/services/license_service.py`
{code_block("backend/licensing-service/src/services/license_service.py", "python")}

##### Full Source Code Injection: `backend/licensing-service/src/services/trial_service.py`
{code_block("backend/licensing-service/src/services/trial_service.py", "python")}

---

#### 4.2.4 REST API Route Endpoints

##### 1. License Lifecycle Routes (`src/routes/licenses.py`)
- **Prefix**: `/api/v1/licenses`
- **Endpoints**:
  - `POST /generate`: Admin endpoint to create a new license key. Requires `AdminRole.ADMIN`. Throttled to 10/min.
  - `POST /validate`: Client validation endpoint. Accepts `license_key` and `device_fingerprint`. Throttled to 30/min.
  - `POST /activate`: Client device binding endpoint. Pairs `license_key` with SHA-256 device fingerprint. Throttled to 20/min.
  - `POST /regenerate`: Rekeying endpoint. Invalidates previous key and issues a replacement. Enforces `regeneration_limit` (default 3). Throttled to 5/min.
  - `POST /revoke`: Admin revocation endpoint. Immediately marks key as revoked. Requires `AdminRole.ADMIN`.
  - `POST /unbind`: Admin manual device reset for user hardware migration. Requires `AdminRole.ADMIN` and a documented reason.
  - `GET /`: Lists all licenses with pagination and status filters. Requires admin privileges.

##### Full Source Code Injection: `backend/licensing-service/src/routes/licenses.py`
{code_block("backend/licensing-service/src/routes/licenses.py", "python")}

##### 2. Server-Side Trial Routes (`src/routes/trials.py`)
- **Prefix**: `/api/v1/trials`
- **Endpoints**:
  - `POST /start`: Initiates or resumes a 30-day free trial for a device fingerprint. Returns signed JWT trial token. Throttled to 10/min.
  - `POST /validate`: Authoritative validation of JWT trial token against server database. Throttled to 30/min.

##### Full Source Code Injection: `backend/licensing-service/src/routes/trials.py`
{code_block("backend/licensing-service/src/routes/trials.py", "python")}

##### 3. Authentication Routes (`src/routes/auth_routes.py`)
- **Prefix**: `/api/v1/auth`
- **Endpoints**:
  - `POST /login`: Validates admin username and password, returning JWT access and refresh tokens. Throttled to 5/min.
  - `POST /refresh`: Issues a new access token given a valid refresh token.

##### Full Source Code Injection: `backend/licensing-service/src/routes/auth_routes.py`
{code_block("backend/licensing-service/src/routes/auth_routes.py", "python")}

##### 4. Payment Gateway Webhook (`src/routes/payment.py`)
- **Prefix**: `/api/v1/payment`
- **Endpoints**:
  - `POST /webhook`: Ingests and verifies Stripe webhook events. On `checkout.session.completed`, automatically provisions a commercial license key tied to the transaction ID.
  - `GET /config`: Returns public payment configuration metadata.

##### Full Source Code Injection: `backend/licensing-service/src/routes/payment.py`
{code_block("backend/licensing-service/src/routes/payment.py", "python")}
"""

