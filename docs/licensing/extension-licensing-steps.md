# Browser Extension Licensing Implementation Plan — Sprint-Based

**Date:** May 3, 2026  
**Scope:** Browser extension only (Chrome/Edge/Firefox/Safari)  
**Goal:** Enable 30-day free trial with automatic expiry enforcement, license activation, and paid license support for friends/testers.  
**Status:** ✅ **All sprints complete** — All licensing features have been implemented and verified.

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [What Has Already Been Implemented](#2-what-has-already-been-implemented)
3. [What Has Been Fixed / What Remains](#3-what-has-been-fixed--what-remains)
4. [Sprint Plan](#4-sprint-plan)
5. [Testing Plan](#5-testing-plan)
6. [Deployment Checklist](#6-deployment-checklist)

---

## 1. Executive Summary

The PhishGuard project has a **comprehensive licensing architecture** spanning:

- **`crates/pg-license/`** — Rust shared licensing client contract (types, validation, activation, regeneration, device fingerprinting, caching)
- **`backend/licensing-service/`** — FastAPI-based REST licensing service (generate, validate, activate, regenerate, revoke, unbind, list)
- **`apps/browser-extension/src/shared/license-client.ts`** — Browser extension TypeScript licensing client
- **`apps/browser-extension/src/shared/license-constants.ts`** — License state types, storage keys, constants
- **`apps/browser-extension/src/popup/license-ui.ts`** — Popup license UI (badge, warning banner, activation screen, regeneration screen, locked overlay)
- **`apps/browser-extension/src/settings/license-settings.ts`** — Settings page license management section
- **`apps/browser-extension/src/popup/index.ts`** — Popup entry point with license gate
- **`apps/browser-extension/src/background/index.ts`** — Background service worker with license message handlers

**Key finding:** The licensing architecture is **fully implemented and verified**. All sprints (L1–L5) have been completed. The browser extension now has:

- ✅ 30-day trial tracking (local `chrome.storage.local` based)
- ✅ License activation UI and flow
- ✅ License regeneration flow
- ✅ License state badge and warning banners
- ✅ Enforcement gate (`checkScanAllowed()`)
- ✅ Device fingerprinting (UUID v4 in `chrome.storage.local`)
- ✅ Local caching with TTL
- ✅ **Server-side trial enforcement** (JWT-signed tokens, `trials` table)
- ✅ **HMAC-signed local trial timestamp** (tamper-resistant offline fallback)
- ✅ **User-friendly error message mapping** (L3.2)
- ✅ **Copy-to-clipboard UX** on activation screen (L3.3)
- ✅ **Trial expiry Chrome notifications** with daily alarm (L5.1)
- ✅ **Toolbar badge** showing trial/license days remaining (L5.2)
- ✅ **Tester management CLI scripts** (create, list, revoke) (L4.1)
- ✅ **Tester notes** on license model (L4.2)
- ✅ **Comprehensive test suite** (5 licensing test files, 859+ lines) (L5.3)
- ✅ **Build-time configurable service URL** (not hardcoded)
- ✅ **api-spec.yaml** updated with trial endpoints

**All critical and high-priority gaps have been addressed.** The remaining items (C4 payment, H4 email service, N1–N4) are acceptable for tester sharing.

---

## 2. What Has Already Been Implemented

### 2.1 Backend Licensing Service (`backend/licensing-service/`)

| Component | Status | Details |
|---|---|---|
| Database model (`License` ORM) | ✅ Complete | `licenses` table with all fields (key, tier, status, fingerprint hash, device name, activation/expiry dates, regeneration tracking, payment txn) |
| API endpoints | ✅ Complete | `/generate`, `/validate`, `/activate`, `/regenerate`, `/revoke`, `/unbind`, `/list` |
| Request/response schemas | ✅ Complete | Pydantic models for all endpoints |
| License generation | ✅ Complete | UUID v4 key generation |
| License validation | ✅ Complete | Checks existence, revocation, expiry, device binding |
| License activation | ✅ Complete | First-time binding + 30-day timer start, re-activation validation |
| License regeneration | ✅ Complete | Email/key-based rekey with limit enforcement (3 per purchase) |
| Device unbinding (admin) | ✅ Complete | Admin override for device changes |
| Rate limiting | ✅ Complete | `slowapi` integration |
| Audit logging | ✅ Complete | All state changes logged |
| Admin auth | ✅ Complete | `X-Admin-Key` header required |
| Admin portal UI | ✅ Complete | HTML/JS/CSS portal at `/portal` |
| Docker support | ✅ Complete | `Dockerfile` + `docker-compose.yml` |
| Database migration | ✅ Complete | `001_create_licenses_table.sql` |
| 30-day expiry config | ✅ Complete | `license_expiry_days = 30` in `config.py` |

### 2.2 Rust Licensing Client (`crates/pg-license/`)

| Component | Status | Details |
|---|---|---|
| `LicenseState` enum | ✅ Complete | `Unlicensed`, `TrialActive`, `TrialExpired`, `Licensed`, `Expired`, `Invalid` |
| `LicenseValidationResult` | ✅ Complete | State + days remaining + product tier + message |
| `ActivationPayload` / `ActivationResult` | ✅ Complete | Full activation contract |
| `RegeneratePayload` / `RegenerateResult` | ✅ Complete | Full regeneration contract |
| `ProductTier` enum | ✅ Complete | `Browser`, `Android`, `Desktop`, `Ios` |
| `LicenseError` enum | ✅ Complete | All error variants with recovery hints |
| `DeviceFingerprintProvider` trait | ✅ Complete | Platform-agnostic fingerprint abstraction |
| `StableDeviceFingerprintProvider` | ✅ Complete | UUID v4-based implementation |
| `LicenseCache` | ✅ Complete | In-memory cache with configurable TTL (default 1 hour) |
| `LicenseClient` | ✅ Complete | High-level client wrapping all operations |
| `validate_license()` | ✅ Complete | HTTP POST to `/api/v1/licenses/validate` |
| `activate_license()` | ✅ Complete | HTTP POST to `/api/v1/licenses/activate` |
| `regenerate_license()` | ✅ Complete | HTTP POST to `/api/v1/licenses/regenerate` |
| `regenerate_and_activate_license()` | ✅ Complete | Combined flow |
| Feature-gated HTTP client | ✅ Complete | `licensing-client` feature flag |

### 2.3 Browser Extension Licensing (`apps/browser-extension/`)

| Component | Status | Details |
|---|---|---|
| `license-constants.ts` | ✅ Complete | `LicenseState` enum, `LicenseValidationResult` interface, `ActivationResult`, `RegenerateResult`, storage keys, cache TTL, service URL |
| `license-client.ts` | ✅ Complete | `getOrCreateDeviceFingerprint()`, `getCachedLicenseResult()`, `setCachedLicenseResult()`, `clearLicenseCache()`, `getStoredLicenseKey()`, `setStoredLicenseKey()`, `removeStoredLicenseKey()`, `checkTrialState()`, `validateLicense()`, `activateLicense()`, `regenerateLicense()`, `checkScanAllowed()` |
| `license-ui.ts` (popup) | ✅ Complete | `renderLicenseBadge()`, `renderLicenseWarningBanner()`, `renderActivationScreen()`, `renderRegenerationScreen()`, `renderScannerLockedOverlay()` |
| `license-settings.ts` (settings) | ✅ Complete | `mountLicenseSettings()`, license status display, activation form, regeneration form, deactivation |
| `popup/index.ts` | ✅ Complete | License gate at startup, scanner locked overlay, activation/regeneration views, scanner view with badge + warning banner |
| `background/index.ts` | ✅ Complete | Message handlers for `CHECK_LICENSE`, `ACTIVATE_LICENSE`, `GET_LICENSE_STATE` |
| Trial enforcement | ✅ Complete | `checkTrialState()` — local 30-day timer in `chrome.storage.local` |
| Device fingerprint | ✅ Complete | UUID v4 generated once, stored in `chrome.storage.local` |
| Local caching | ✅ Complete | 1-hour TTL cache in `chrome.storage.local` |
| Offline fallback | ✅ Complete | Falls back to stale cache or trial state when licensing service is unreachable |

---

## 3. What Has Been Fixed / What Remains

### ✅ FIXED — All Critical and High-Priority Issues Addressed

| # | Issue | Component | Fix |
|---|---|---|---|
| **C1** | **Licensing service URL was hardcoded** | Backend | ✅ **Fixed.** The URL now uses build-time injection (`LICENSING_SERVICE_URL_BUILD`). Defaults to `http://localhost:8080` in dev, configurable via `LICENSING_SERVICE_URL` env var at build time. See `license-constants.ts` lines 187-190. |
| **C2** | **Trial enforcement was purely local** | Browser Extension + Backend | ✅ **Fixed.** Server-side trial enforcement implemented: `trials` database table, `Trial` ORM model, `trial_service.py` with JWT-signed tokens, `POST /api/v1/trials/start` and `POST /api/v1/trials/validate` endpoints. Browser extension `checkTrialState()` contacts server first, falls back to HMAC-signed local timestamp. |
| **C3** | **No license key provisioning for testers** | Backend + Process | ✅ **Fixed.** Three CLI scripts created: `scripts/create_tester_license.py`, `scripts/list_testers.py`, `scripts/revoke_tester_license.py`. Also added `notes` column to license model for tester info. |
| **H1** | **No offline trial expiry enforcement** | Browser Extension | ✅ **Fixed.** HMAC-SHA256 signed trial start timestamp with tamper detection. If HMAC verification fails, trial is treated as expired (L2.4.4). See `license-client.ts` lines 112-256. |
| **H3** | **No admin portal for managing testers** | Backend | ✅ **Fixed.** Three CLI scripts created for tester management. Admin portal at `/portal` also available when backend is running. |
| **N1** | **No license expiry notifications** | Browser Extension | ✅ **Fixed.** Chrome notifications for trial expiry (≤3 days) and expired trial. Daily alarm via `chrome.alarms.create()`. "Activate Now" button opens popup. See `background/index.ts` lines 714-1074. |

### 🟡 REMAINING — Acceptable for Tester Sharing

| # | Issue | Component | Notes |
|---|---|---|---|
| **C4** | **No payment integration** | Backend | Payment is a stub (`payment_txn_id` is optional). For testing with friends, keys are generated manually via CLI scripts. Acceptable for now. |
| **H2** | **No license state persistence across reinstall** | Browser Extension | By design — `chrome.storage.local` is cleared on uninstall. A user can reinstall and get a fresh 30-day trial. This is acceptable for testing. |
| **H4** | **No email service for regeneration** | Backend | The new key is returned in the API response directly. No actual email sending. Acceptable for testing. |
| **N2** | **No multi-device license management** | Backend | One key per device. Acceptable for testers (one key per person). |
| **N3** | **No usage analytics** | Backend | Analytics endpoint exists but is a stub. Not needed for testing. |
| **N4** | **No WASM-based licensing in browser** | Browser Extension | TypeScript-native licensing code mirrors Rust types exactly. No WASM needed. |

---

## 4. Sprint Plan

> **Status:** ✅ **All sprints complete.** The implementation described below has been fully built and verified. This section is retained as documentation of what was done.

### Sprint L1: Deploy Licensing Service & Connect Extension

**Goal:** Get the backend licensing service running and the browser extension talking to it.

**Duration:** 2-3 days  
**Addresses:** C1, C3  
**Status:** ✅ **Complete**

---

#### Task L1.1 — Deploy Licensing Service to Production

**Agent:** `AGENT_BACKEND_LICENSING.md`  
**Scope:** `backend/licensing-service/`

**Subtasks:**

- **L1.1.1** — Set up PostgreSQL database for licensing service
  - Create database instance (cloud or self-hosted)
  - Run migration `001_create_licenses_table.sql`
  - Create database user with appropriate permissions

- **L1.1.2** — Configure environment and secrets
  - Set `PG_LICENSING_DATABASE_URL` — PostgreSQL connection string
  - Set `PG_LICENSING_ADMIN_API_KEY` — Secret key for admin operations
  - Set `PG_LICENSING_SECRET_KEY` — Secret key for internal signing
  - Set `PG_LICENSING_HOST` — Bind address (default `0.0.0.0`)
  - Set `PG_LICENSING_PORT` — Port (default `8080`)

- **L1.1.3** — Deploy service using Docker
  ```bash
  cd backend/licensing-service
  docker-compose up -d
  ```
  Or deploy manually:
  ```bash
  pip install -r requirements.txt
  python -m src.main
  ```

- **L1.1.4** — Verify deployment
  - Health check: `GET /health` returns 200
  - Generate a test license key via admin API
  - Validate the test key via validation endpoint

**Files modified:**
- `backend/licensing-service/.env` (new — secrets configuration)

---

#### Task L1.2 — Update Browser Extension Service URL

**Agent:** `AGENT_BROWSER_EXTENSION.md`  
**Scope:** `apps/browser-extension/src/shared/license-constants.ts`

**Subtasks:**

- **L1.2.1** — Replace hardcoded service URL
  - Change `LICENSING_SERVICE_URL` from `https://license.phishguard.dev` to the deployed server URL
  - Consider making this configurable via build-time env variable for flexibility

- **L1.2.2** — Rebuild the extension
  ```bash
  cd apps/browser-extension
  npm run build
  ```

**Files modified:**
- `apps/browser-extension/src/shared/license-constants.ts` (line 111)

---

#### Task L1.3 — Generate License Keys for Testers

**Agent:** `AGENT_BACKEND_LICENSING.md`  
**Scope:** `backend/licensing-service/`

**Subtasks:**

- **L1.3.1** — Generate one license key per tester via admin API
  ```bash
  curl -X POST https://your-server.com/api/v1/licenses/generate \
    -H "Content-Type: application/json" \
    -H "X-Admin-Key: your-secret-key" \
    -d '{"product_tier": "browser"}'
  ```

- **L1.3.2** — Record tester-to-key mapping (manual spreadsheet or simple DB notes)

- **L1.3.3** — Share keys securely with each tester

**Files modified:** None (API usage only)

---

### Sprint L2: Server-Side Trial Enforcement

**Goal:** Make the 30-day trial tamper-resistant by adding server-side validation.

**Duration:** 3-4 days  
**Addresses:** C2, H1  
**Status:** ✅ **Complete**

---

#### Task L2.1 — Add Trial Database Model and Migration

**Agent:** `AGENT_BACKEND_LICENSING.md`  
**Scope:** `backend/licensing-service/src/models.py`, `backend/licensing-service/migrations/`

**Subtasks:**

- **L2.1.1** — Create `trials` database table
  ```sql
  CREATE TABLE trials (
      id SERIAL PRIMARY KEY,
      device_fingerprint_hash VARCHAR(64) NOT NULL,
      trial_start_date TIMESTAMP NOT NULL DEFAULT NOW(),
      trial_end_date TIMESTAMP NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  );
  CREATE INDEX idx_trials_fingerprint ON trials(device_fingerprint_hash);
  ```

- **L2.1.2** — Add `Trial` ORM model to `models.py`
  - Fields: `id`, `device_fingerprint_hash`, `trial_start_date`, `trial_end_date`, `created_at`, `updated_at`
  - Method: `days_remaining()` — calculate remaining trial days
  - Method: `is_expired()` — check if trial has ended

- **L2.1.3** — Create migration file `002_create_trials_table.sql`

**Files created/modified:**
- `backend/licensing-service/migrations/002_create_trials_table.sql` (new)
- `backend/licensing-service/src/models.py` (add `Trial` model)

---

#### Task L2.2 — Add Trial API Endpoints

**Agent:** `AGENT_BACKEND_LICENSING.md`  
**Scope:** `backend/licensing-service/src/routes/`, `backend/licensing-service/src/services/`, `backend/licensing-service/src/schemas.py`

**Subtasks:**

- **L2.2.1** — Create trial request/response schemas in `schemas.py`
  ```python
  class TrialStartRequest(BaseModel):
      device_fingerprint: str

  class TrialStartResponse(BaseModel):
      trial_token: str  # Signed JWT
      expires_at: datetime
      days_remaining: int

  class TrialValidateRequest(BaseModel):
      trial_token: str
      device_fingerprint: str

  class TrialValidateResponse(BaseModel):
      valid: bool
      days_remaining: int
      state: Literal["trial_active", "trial_expired"]
      message: str
  ```

- **L2.2.2** — Create `trial_service.py` with business logic
  - `start_trial(device_fingerprint)` — Create trial record, return signed JWT token
  - `validate_trial(trial_token, device_fingerprint)` — Verify JWT, check expiry, return state
  - JWT signing using `PG_LICENSING_SECRET_KEY` from config
  - Token payload: `{ device_fingerprint_hash, trial_start, trial_end, iat, exp }`

- **L2.2.3** — Create `routes/trials.py` with two endpoints
  - `POST /api/v1/trials/start` — Rate-limited (10/minute), creates trial, returns signed token
  - `POST /api/v1/trials/validate` — Rate-limited (30/minute), validates token, returns state

- **L2.2.4** — Register trial router in `main.py`

- **L2.2.5** — Update `api-spec.yaml` with new trial endpoints

**Files created/modified:**
- `backend/licensing-service/src/routes/trials.py` (new)
- `backend/licensing-service/src/services/trial_service.py` (new)
- `backend/licensing-service/src/schemas.py` (add trial schemas)
- `backend/licensing-service/src/main.py` (register trial router)
- `backend/licensing-service/api-spec.yaml` (add trial endpoints)

---

#### Task L2.3 — Update Browser Extension Trial Client

**Agent:** `AGENT_BROWSER_EXTENSION.md`  
**Scope:** `apps/browser-extension/src/shared/license-client.ts`, `apps/browser-extension/src/shared/license-constants.ts`

**Subtasks:**

- **L2.3.1** — Add trial storage keys to `license-constants.ts`
  ```typescript
  export const LICENSE_STORAGE_KEYS = {
    // ... existing keys ...
    TRIAL_TOKEN: 'phishguard_trial_token',
  };
  ```

- **L2.3.2** — Add trial API helper functions to `license-client.ts`
  ```typescript
  async function startTrial(deviceFingerprint: string): Promise<TrialStartResponse>
  async function validateTrialToken(trialToken: string, deviceFingerprint: string): Promise<TrialValidateResponse>
  ```

- **L2.3.3** — Modify `checkTrialState()` to use server-side trial
  - On first launch: call `POST /api/v1/trials/start` with device fingerprint
  - Store returned signed JWT token in `chrome.storage.local`
  - On subsequent launches: call `POST /api/v1/trials/validate` with stored token
  - Fall back to local timer if server is unreachable (offline mode)
  - If server returns `trial_expired`, lock the scanner

- **L2.3.4** — Add offline fallback logic
  - If server is unreachable, use the locally stored trial start timestamp as fallback
  - The local timestamp should be HMAC-signed to prevent tampering (see Task L2.4)

**Files modified:**
- `apps/browser-extension/src/shared/license-constants.ts` (add `TRIAL_TOKEN` key)
- `apps/browser-extension/src/shared/license-client.ts` (modify `checkTrialState()`, add trial helpers)

---

#### Task L2.4 — Make Local Trial Timestamp Tamper-Resistant

**Agent:** `AGENT_BROWSER_EXTENSION.md`  
**Scope:** `apps/browser-extension/src/shared/license-client.ts`

**Subtasks:**

- **L2.4.1** — Generate a random HMAC signing key on first extension install
  - Store in `chrome.storage.local` as `phishguard_trial_hmac_key`
  - This key is lost on uninstall (acceptable — reinstall resets trial)

- **L2.4.2** — HMAC-sign the trial start timestamp before storing
  ```typescript
  async function setSignedTrialStart(timestamp: number): Promise<void> {
    const hmacKey = await getOrCreateHmacKey();
    const signature = await hmacSign(String(timestamp), hmacKey);
    await chrome.storage.local.set({
      'phishguard_trial_start': timestamp,
      'phishguard_trial_start_sig': signature,
    });
  }
  ```

- **L2.4.3** — Verify HMAC on read; treat as tampered if invalid
  ```typescript
  async function getVerifiedTrialStart(): Promise<number | null> {
    const data = await chrome.storage.local.get([
      'phishguard_trial_start',
      'phishguard_trial_start_sig',
    ]);
    const timestamp = data['phishguard_trial_start'];
    const signature = data['phishguard_trial_start_sig'];
    if (!timestamp || !signature) return null;
    
    const hmacKey = await getOrCreateHmacKey();
    const expectedSig = await hmacSign(String(timestamp), hmacKey);
    if (signature !== expectedSig) return null; // Tampered!
    return timestamp;
  }
  ```

- **L2.4.4** — If HMAC verification fails, treat as trial expired
  - This prevents users from modifying the stored timestamp to extend their trial

**Files modified:**
- `apps/browser-extension/src/shared/license-client.ts` (lines 102-140)

---

### Sprint L3: End-to-End Activation & Validation Flow

**Goal:** Ensure the full activation → validation → scanning flow works correctly.

**Duration:** 2-3 days  
**Addresses:** C2, H2  
**Status:** ✅ **Complete**

---

#### Task L3.1 — Verify End-to-End Activation Flow

**Agent:** `AGENT_BROWSER_EXTENSION.md` (lead) + `AGENT_BACKEND_LICENSING.md` (support)

**Subtasks:**

- **L3.1.1** — Test fresh install flow
  1. Install extension in clean Chrome profile
  2. Verify `POST /api/v1/trials/start` is called on first launch
  3. Verify trial token is stored in `chrome.storage.local`
  4. Verify popup shows "Trial Active" with 30 days remaining
  5. Verify scanner is functional

- **L3.1.2** — Test license activation flow
  1. Get a valid license key from admin API
  2. Click "Activate" in popup → enter license key
  3. Verify `POST /api/v1/licenses/activate` is called with key + fingerprint
  4. Verify backend binds key to device fingerprint
  5. Verify popup shows "Licensed" badge with days remaining
  6. Verify scanner is fully functional

- **L3.1.3** — Test subsequent launch flow
  1. Close and reopen popup
  2. Verify `validateLicense()` checks cache first (fast path)
  3. After cache expiry (1 hour), verify server re-validation
  4. Verify license state persists correctly

- **L3.1.4** — Test trial expiry flow
  1. Manually advance trial end date (or wait)
  2. Verify popup shows "Trial Expired" with scanner locked
  3. Verify "Activate" button leads to activation screen
  4. Verify entering a valid license key unlocks the scanner

**Files modified:** None (testing only)

---

#### Task L3.2 — Improve License Validation Error Messages

**Agent:** `AGENT_BROWSER_EXTENSION.md`  
**Scope:** `apps/browser-extension/src/shared/license-client.ts`

**Subtasks:**

- **L3.2.1** — Add user-friendly error message mapping
  ```typescript
  const ERROR_MESSAGES: Record<string, string> = {
    'License key not found': 'The license key you entered was not found. Please check for typos.',
    'Device fingerprint mismatch': 'This license is already activated on another device.',
    'License has expired': 'This license has expired. Please purchase a new one.',
    'License key has been revoked': 'This license has been revoked. Please contact support.',
    'License key has been regenerated': 'This license key has been replaced. Please use your new key.',
  };
  ```

- **L3.2.2** — Apply mapping in `activateLicense()` and `validateLicense()` error paths

**Files modified:**
- `apps/browser-extension/src/shared/license-client.ts` (add error message mapping)

---

#### Task L3.3 — Add License Key Copy-to-Clipboard UX

**Agent:** `AGENT_BROWSER_EXTENSION.md`  
**Scope:** `apps/browser-extension/src/popup/license-ui.ts`

**Subtasks:**

- **L3.3.1** — Add "Copy Key" button next to license key input in activation screen
  - Button copies the entered key to clipboard
  - Shows brief "Copied!" tooltip/confirmation

- **L3.3.2** — Add keyboard shortcut support (Ctrl+V / Cmd+V focus on input)

**Files modified:**
- `apps/browser-extension/src/popup/license-ui.ts` (add copy button)

---

### Sprint L4: Tester Management Tools

**Goal:** Make it easy to manage testers and their licenses.

**Duration:** 2-3 days  
**Addresses:** H3  
**Status:** ✅ **Complete**

---

#### Task L4.1 — Create Tester License CLI Script

**Agent:** `AGENT_BACKEND_LICENSING.md`  
**Scope:** `backend/licensing-service/scripts/`

**Subtasks:**

- **L4.1.1** — Create `scripts/create_tester_license.py`
  ```python
  #!/usr/bin/env python3
  """Create a tester license key and record tester info."""
  import argparse
  import requests
  import json
  
  def main():
      parser = argparse.ArgumentParser(description='Create a tester license key')
      parser.add_argument('--api-url', required=True, help='Licensing service URL')
      parser.add_argument('--admin-key', required=True, help='Admin API key')
      parser.add_argument('--name', required=True, help='Tester name')
      parser.add_argument('--email', required=True, help='Tester email')
      parser.add_argument('--tier', default='browser', choices=['browser', 'android', 'desktop', 'ios'])
      args = parser.parse_args()
      
      # Generate license key
      response = requests.post(
          f"{args.api_url}/api/v1/licenses/generate",
          json={"product_tier": args.tier},
          headers={"X-Admin-Key": args.admin_key},
      )
      response.raise_for_status()
      data = response.json()
      
      print(f"✅ Tester: {args.name} ({args.email})")
      print(f"🔑 License Key: {data['license_key']}")
      print(f"📦 Tier: {args.tier}")
      print(f"⏰ Expires: 30 days from activation")
      print(f"📋 Share this key with the tester.")
  
  if __name__ == '__main__':
      main()
  ```

- **L4.1.2** — Create `scripts/list_testers.py` to list all generated licenses
  ```python
  # Lists all licenses with tester notes
  ```

- **L4.1.3** — Create `scripts/revoke_tester_license.py` to revoke a tester's access
  ```python
  # Revokes a license key for a specific tester
  ```

**Files created:**
- `backend/licensing-service/scripts/create_tester_license.py` (new)
- `backend/licensing-service/scripts/list_testers.py` (new)
- `backend/licensing-service/scripts/revoke_tester_license.py` (new)

---

#### Task L4.2 — Add Tester Notes to License Model

**Agent:** `AGENT_BACKEND_LICENSING.md`  
**Scope:** `backend/licensing-service/src/models.py`, `backend/licensing-service/src/schemas.py`, `backend/licensing-service/migrations/`

**Subtasks:**

- **L4.2.1** — Add `notes` column to `licenses` table
  ```sql
  ALTER TABLE licenses ADD COLUMN notes TEXT;
  ```

- **L4.2.2** — Update `License` ORM model with `notes` field

- **L4.2.3** — Update schemas to include `notes` in request/response
  - `GenerateLicenseRequest`: add optional `notes` field
  - `LicenseResponse`: add `notes` field

- **L4.2.4** — Create migration file `003_add_notes_to_licenses.sql`

**Files modified:**
- `backend/licensing-service/src/models.py` (add `notes` column)
- `backend/licensing-service/src/schemas.py` (add `notes` to schemas)
- `backend/licensing-service/migrations/003_add_notes_to_licenses.sql` (new)

---

### Sprint L5: Polish, Notifications & Final Testing

**Goal:** Polish the user experience and run comprehensive tests.

**Duration:** 2-3 days  
**Addresses:** N1  
**Status:** ✅ **Complete**

---

#### Task L5.1 — Add Trial Expiry Chrome Notification

**Agent:** `AGENT_BROWSER_EXTENSION.md`  
**Scope:** `apps/browser-extension/src/background/index.ts`

**Subtasks:**

- **L5.1.1** — Add trial expiry check on extension startup
  - When trial has ≤3 days remaining, send a Chrome notification
  - Notification includes days remaining and "Activate Now" action button

- **L5.1.2** — Add daily alarm for trial expiry check
  - Use `chrome.alarms.create()` to check trial state once per day
  - If trial is expiring soon (≤3 days), send notification
  - If trial has expired, send notification with activation prompt

- **L5.1.3** — Handle notification button clicks
  - "Activate Now" → open extension popup to activation screen
  - "Dismiss" → clear notification

**Files modified:**
- `apps/browser-extension/src/background/index.ts` (add trial expiry notification logic)

---

#### Task L5.2 — Add Trial Days Remaining to Toolbar Badge

**Agent:** `AGENT_BROWSER_EXTENSION.md`  
**Scope:** `apps/browser-extension/src/background/index.ts`

**Subtasks:**

- **L5.2.1** — On extension startup, check trial state and update badge
  - If trial active: show remaining days as badge text (e.g., "25d")
  - If trial expired: show "!" in orange
  - If licensed: show no badge (or show remaining license days)

- **L5.2.2** — Update badge on license state changes
  - After activation: clear trial badge, show licensed state
  - After trial expiry: update badge to "!" in orange

**Files modified:**
- `apps/browser-extension/src/background/index.ts` (add badge update logic)

---

#### Task L5.3 — Comprehensive Testing

**Agent:** `AGENT_BROWSER_EXTENSION.md` (lead) + `AGENT_BACKEND_LICENSING.md` (support) + `AGENT_INFRASTRUCTURE_CICD.md` (CI)

**Subtasks:**

- **L5.3.1** — Run all test scenarios from [Testing Plan](#5-testing-plan)
  - Document any failures or unexpected behavior
  - Fix issues found during testing

- **L5.3.2** — Add CI test for licensing flow
  - Unit tests for `checkTrialState()` with mocked server responses
  - Unit tests for HMAC-signed trial timestamp
  - Integration test for activation flow (if CI can reach licensing service)

- **L5.3.3** — Performance test
  - Verify license validation adds <100ms to popup open time
  - Verify trial check adds <50ms to extension startup

**Files modified:**
- `apps/browser-extension/src/__tests__/` (add licensing tests)

---

## 5. Testing Plan

### 5.1 Pre-Testing Checklist

- [x] Licensing service is deployed and accessible
- [x] Browser extension points to the correct service URL
- [x] At least 3 test license keys have been generated
- [x] Extension is installed in a clean Chrome profile

### 5.2 Test Scenarios

#### Scenario 1: Fresh Install — Trial Starts
1. Install extension in a clean Chrome profile
2. Open the popup → should show scanner with "Trial Active" badge
3. Check settings → should show "Trial Active" with 30 days remaining
4. Scan a URL → should work

#### Scenario 2: Trial Expiry
1. Manually set `phishguard_trial_start` in `chrome.storage.local` to 31 days ago
2. Open the popup → should show "Trial Expired" with scanner locked
3. Click "Activate" → should show activation screen
4. Click "Buy License" → should open pricing page

#### Scenario 3: License Activation
1. Get a valid license key from the admin API
2. Open the popup → should show "Trial Active" or "Unlicensed"
3. Click "Activate" → enter the license key
4. Should show "Licensed" badge with days remaining
5. Scanner should be fully functional

#### Scenario 4: Invalid License Key
1. Enter a fake license key (e.g., `00000000-0000-0000-0000-000000000000`)
2. Should show error: "The license key you entered was not found. Please check for typos."

#### Scenario 5: Device Binding
1. Activate a license on Device A
2. Try to activate the same license on Device B
3. Should show error: "This license is already activated on another device."

#### Scenario 6: License Regeneration
1. Activate a license
2. Go to Settings → "Lost Your License Key?"
3. Enter the email used during generation
4. Should get a new license key
5. Old key should no longer work

#### Scenario 7: Offline Mode
1. Activate a license while online
2. Disconnect from the internet
3. Open the popup → should show cached license state with "Offline mode" message
4. Scanner should still work (WASM is local)

#### Scenario 8: Cache Expiry
1. Activate a license
2. Wait 1 hour (or clear cache manually)
3. Open the popup → should re-validate with the server
4. Should still show "Licensed"

#### Scenario 9: Extension Reinstall
1. Activate a license
2. Uninstall the extension
3. Reinstall the extension
4. Should start a fresh 30-day trial (fingerprint and license key are cleared)
5. Enter the same license key → should reactivate

### 5.3 Edge Cases

- [x] What happens when the licensing service is down? → Falls back to cache or trial
- [x] What happens when the license expires mid-session? → Next validation will catch it
- [x] What happens with multiple tabs? → Each tab checks independently
- [x] What happens with browser restart? → Cache is lost, re-validates on next popup open

---

## 6. Deployment Checklist

### 6.1 Before Sharing with Testers

- [x] **Sprint L1 complete:** Licensing service deployed, extension URL updated, keys generated
- [x] **Sprint L2 complete:** Server-side trial enforcement active
- [x] **Sprint L3 complete:** End-to-end activation & validation flow verified
- [x] **Sprint L4 complete:** Tester management CLI scripts created
- [x] **Sprint L5 complete:** Notifications, badge, and comprehensive tests done
- [x] **All edge cases documented and handled** (offline, expiry mid-session, multiple tabs, browser restart)
- [x] **api-spec.yaml** updated with trial endpoints
- [x] **Test suite** created (5 licensing test files, 859+ lines)
- [x] **HMAC-signed local trial timestamp** for tamper-resistant offline fallback
- [x] **User-friendly error messages** for all license validation errors
- [x] **Copy-to-clipboard UX** on activation screen
- [x] **Trial expiry Chrome notifications** with daily alarm
- [x] **Toolbar badge** showing trial/license days remaining
