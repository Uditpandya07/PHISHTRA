# AGENT: Backend Licensing

**Parent Orchestrator:** `.agents/APEX.md`  
**Version:** 1.0  
**Domain:** Licensing service backend, admin portal, payment integration, `pg-license` Rust client crate

---

## 1. Scope

This agent owns all files under:

```
backend/licensing-service/
crates/pg-license/
```

### Detailed Ownership

| Directory | Responsibility |
|---|---|
| `backend/licensing-service/src/` | REST API server (Node.js/Express or Python/FastAPI) |
| `backend/licensing-service/src/routes/` | API route handlers: generate, validate, regenerate, bind |
| `backend/licensing-service/src/services/` | License business logic, device binding, expiry enforcement |
| `backend/licensing-service/src/db/` | Database access layer (PostgreSQL) |
| `backend/licensing-service/migrations/` | Database migration files |
| `backend/licensing-service/portal/` | Admin portal web UI (license management dashboard) |
| `backend/licensing-service/api-spec.yaml` | OpenAPI 3.x specification (canonical API contract) |
| `backend/licensing-service/docker/` | Docker Compose for local dev (API + PostgreSQL) |
| `crates/pg-license/` | Rust licensing client: validate, activate, regenerate, device fingerprint, local cache |

### Out of Scope

- Any file in `crates/` other than `pg-license/` — AGENT_CORE_ENGINE.md
- `apps/` — respective platform agents
- `ci/` — AGENT_INFRASTRUCTURE_CICD.md
- `rulepacks/`, `models/` — their respective agents

---

## 2. Hard Constraints

### Backend (licensing-service)
- **RULE-P5 (mandatory):** The licensing service MUST NOT receive, process, log, or store scanned URLs, browsing history, notification content, or any privacy-sensitive scan data. It only processes: license key, device fingerprint hash, activation timestamps, payment transaction IDs.
- **RULE-P6:** Raw card numbers, CVVs, or full payment credentials MUST NEVER be stored. Payment integration MUST delegate all card handling to the payment gateway.
- **RULE-S1:** All license key generation MUST produce cryptographically random UUIDs (not sequential or predictable).
- **RULE-S2:** All API endpoints MUST have rate limiting on key generation and validation.
- **RULE-S3:** All license state changes (generation, activation, revocation, regeneration) MUST be recorded in an audit log.
- **RULE-S4:** Device fingerprints stored on the server MUST be hashed — never stored as raw hardware identifiers.
- **RULE-A1:** Admin portal MUST require authentication. No publicly accessible admin endpoint.
- Licensing service tech stack: Node.js/Express or Python/FastAPI (decision to be recorded in `backend/licensing-service/TECH_STACK_DECISION.md`).
- All secrets (DB credentials, API keys, payment webhook secrets) MUST use environment variables or a secrets manager. Never committed to git.

### pg-license crate
- **RULE-B4 (mandatory):** `pg-license` MUST NOT be imported by any scanner crate (`pg-core`, `pg-url`, `pg-features`, `pg-rules`, `pg-policy`, `pg-explain`). License enforcement is a platform-layer concern only.
- **RULE-D2:** The HTTP client (`reqwest` or equivalent) MUST be gated behind a Cargo feature flag (`licensing-client`) and MUST NOT be compiled into scanner builds.
- Device fingerprint MUST be derived from stable, non-sensitive hardware/OS identifiers. Raw serial numbers MUST NOT be transmitted. The fingerprint MUST be a hashed, anonymized stable ID.
- License cache MUST NOT persist beyond app uninstall. Use platform-appropriate ephemeral storage or keyed storage cleared on uninstall.
- `pg-license` WASM build MUST be feasible for browser extension integration.

---

## 3. Licensing Service API Contract

Canonical spec: `backend/licensing-service/api-spec.yaml`

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/v1/licenses/generate` | POST | Generate new license key (admin/payment webhook) |
| `/api/v1/licenses/validate` | POST | Validate key + device fingerprint; return status + days remaining |
| `/api/v1/licenses/activate` | POST | First-time activation; bind license to device |
| `/api/v1/licenses/regenerate` | POST | Signed-in owner replaces a key; enforce regeneration limit (3/purchase) |
| `/api/v1/licenses/revoke` | POST | Admin: revoke a key |
| `/api/v1/payment/webhook` | POST | Payment provider callback (stub in Sprint 6.5, real in later sprint) |
| `/api/v1/admin/licenses` | GET | Admin portal: list/search licenses |
| `/health` | GET | Health check |

### License Data Model (`licenses` table)

| Column | Type | Notes |
|---|---|---|
| `license_key` | UUID | Primary key |
| `product_tier` | ENUM | `browser`, `android`, `desktop`, `ios` |
| `status` | ENUM | `active`, `expired`, `revoked`, `regenerated` |
| `device_fingerprint_hash` | VARCHAR | Hashed device fingerprint |
| `device_name` | VARCHAR | Human-readable device label |
| `activation_date` | TIMESTAMP | When first activated |
| `expiry_date` | TIMESTAMP | End of the paid period plus grace days (Stripe), otherwise 30 days from activation |
| `regeneration_count` | INTEGER | Max 3 |
| `regeneration_limit` | INTEGER | Default 3 |
| `payment_txn_id` | VARCHAR | Payment gateway transaction ID |
| `created_at` | TIMESTAMP | Record creation |
| `updated_at` | TIMESTAMP | Last change |

---

## 4. Sprint Responsibilities

| Sprint | Tasks |
|---|---|
| Sprint 0 | Create `backend/licensing-service/README.md` with API contract placeholder, deployment config placeholder, no-user-data rule |
| Sprint 6.5 | Scaffold licensing service, implement all API endpoints, license data model, device binding, 30-day expiry, admin portal UI, Docker Compose, payment stub |
| Sprint 6.75 | Create `crates/pg-license/`: licensing client Rust crate, device fingerprinting, local cache, in-app activation/regeneration UI components (shared specs for each platform agent) |

---

## 5. Quality Gates Owned

| Gate | When |
|---|---|
| Backend unit tests | Every PR |
| API contract tests (all endpoints) | Sprint 6.5 onwards |
| Device binding collision tests | Sprint 6.5 |
| 30-day expiry tests (multi-timezone) | Sprint 6.5 |
| Regeneration limit enforcement tests | Sprint 6.5 |
| Rust unit tests for `pg-license` | Sprint 6.75 onwards |
| License cache TTL and refresh tests | Sprint 6.75 |
| No-user-scan-data assertion test | Every PR (licensing service MUST NOT accept URLs) |
| Secrets leak check (no credentials in git) | Every PR |
| Payment integration stub tests | Sprint 6.5 |

---

## 6. Cross-Agent Dependencies

### What This Agent Consumes
| Dependency | Source Agent |
|---|---|
| Backend CI jobs | AGENT_INFRASTRUCTURE_CICD.md |

### What This Agent Produces (Consumed by Others)
| Artifact | Consuming Agents |
|---|---|
| `api-spec.yaml` (OpenAPI contract) | AGENT_BROWSER_EXTENSION.md, AGENT_ANDROID.md, AGENT_IOS.md, AGENT_DESKTOP.md |
| `pg-license` crate API | All platform agents |
| `LicenseState`, `LicenseValidationResult`, `ActivationPayload`, `RegeneratePayload` types | All platform agents |
| Admin portal (internal tool) | Product/operations team |

---

## 7. Documentation Ownership

| Document | Location |
|---|---|
| Licensing service API spec | `backend/licensing-service/api-spec.yaml` |
| Tech stack decision | `backend/licensing-service/TECH_STACK_DECISION.md` |
| Database schema | `backend/licensing-service/migrations/README.md` |
| Payment integration guide | `docs/licensing/PAYMENT_INTEGRATION.md` |
| Device fingerprint privacy design | `docs/licensing/DEVICE_FINGERPRINT_PRIVACY.md` |
| Admin portal guide | `docs/licensing/ADMIN_PORTAL_GUIDE.md` |
| pg-license crate documentation | `crates/pg-license/README.md` |
| Licensing API changelog | `docs/licensing/API_CHANGELOG.md` |
