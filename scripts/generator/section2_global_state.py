# scripts/generator/section2_global_state.py
"""Section 2: Global State & Environment Configuration."""

def generate_section2() -> str:
    return """---

## 2. GLOBAL STATE & ENVIRONMENT CONFIGURATION

### 2.1 Complete Environment Variables Schema (`.env.example`)

Below is the exhaustive, zero-loss schema of all environment variables recognized across the Phishtra repository, formatted as `.env.example` with detailed inline descriptions of default values, data types, security implications, and subsystem bindings:

```bash
# ==============================================================================
# PHISHTRA ECOSYSTEM: MASTER ENVIRONMENT CONFIGURATION
# ==============================================================================

# ------------------------------------------------------------------------------
# 1. BACKEND LICENSING SERVICE (backend/licensing-service/)
# ------------------------------------------------------------------------------

# Database Connection (Async Engine - SQLAlchemy asyncpg / aiosqlite)
# Format: postgresql+asyncpg://<user>:<password>@<host>:<port>/<dbname>
# Development Fallback: sqlite+aiosqlite:///./phishtra_licensing.db
PG_LICENSING_DATABASE_URL=postgresql+asyncpg://postgres:postgres@localhost:5432/phishtra_licensing

# Synchronous Database Connection (For Alembic migrations and CLI administration scripts)
# Format: postgresql+psycopg2://<user>:<password>@<host>:<port>/<dbname>
# Development Fallback: sqlite:///./phishtra_licensing.db
PG_LICENSING_DATABASE_URL_SYNC=postgresql+psycopg2://postgres:postgres@localhost:5432/phishtra_licensing

# HTTP Server Network Bind Configuration
PG_LICENSING_HOST=0.0.0.0
PG_LICENSING_PORT=8080
PG_LICENSING_LOG_LEVEL=info # Allowed: debug, info, warning, error, critical

# Product Licensing Policy Knobs
# Number of calendar days an activated license remains in 'active' state before expiring
PG_LICENSING_LICENSE_EXPIRY_DAYS=30
# Maximum number of key regenerations/rekeys permitted per customer
PG_LICENSING_LICENSE_REGENERATION_LIMIT=3

# Cryptographic & Authentication Secrets (CRITICAL: Rotate in production)
# Secret key used for signing administrative JWT tokens and trial validation tokens
PG_LICENSING_SECRET_KEY=change-me-to-a-cryptographically-secure-random-secret-key-32bytes
# Fallback static admin API key passed via 'X-Admin-Key' header when JWT is bypassed
PG_LICENSING_ADMIN_API_KEY=change-me-admin-api-key-string

# Admin RBAC User Store (JSON string mapping usernames to bcrypt password hashes and roles)
# Supported roles: 'admin' (full access), 'support' (unbind/revoke), 'read_only' (audit/metrics)
# Example: '{"admin": {"password": "<bcrypt_hash>", "role": "admin"}}'
PG_LICENSING_ADMIN_CREDENTIALS=""

# JWT Token Expiration Lifecycles
PG_LICENSING_ACCESS_TOKEN_EXPIRE_MINUTES=60
PG_LICENSING_REFRESH_TOKEN_EXPIRE_DAYS=7

# SlowAPI Rate Limiting Directives (Defends against key bruteforcing and DoS)
PG_LICENSING_RATE_LIMIT_DEFAULT=60/minute
PG_LICENSING_RATE_LIMIT_VALIDATE=30/minute
PG_LICENSING_RATE_LIMIT_GENERATE=10/minute
PG_LICENSING_RATE_LIMIT_ACTIVATE=20/minute
PG_LICENSING_RATE_LIMIT_REGENERATE=5/minute
PG_LICENSING_RATE_LIMIT_REVOKE=20/minute
PG_LICENSING_RATE_LIMIT_UNBIND=10/minute
PG_LICENSING_RATE_LIMIT_LOGIN=5/minute

# Stripe Payment Gateway Webhook Integration
# Secret key for interacting with Stripe REST API (sk_test_... or sk_live_...)
PG_LICENSING_STRIPE_API_KEY=sk_test_51...your_test_key...
# Webhook signing secret used to verify Stripe-Signature header authenticity
PG_LICENSING_STRIPE_WEBHOOK_SECRET=whsec_...your_webhook_signing_secret...


# ------------------------------------------------------------------------------
# 2. WEB DASHBOARD & MARKETING SHOWCASE (apps/web-dashboard/)
# ------------------------------------------------------------------------------

# Base URL for the licensing backend REST endpoints
# Consumed by Vite during build/dev and exposed via import.meta.env.VITE_API_URL
VITE_API_URL=http://localhost:8080


# ------------------------------------------------------------------------------
# 3. ANDROID APPLICATION BUILD & SIGNING (apps/android/)
# ------------------------------------------------------------------------------

# File path to the Android production upload keystore (.jks)
PHISHGUARD_KEYSTORE_PATH=phishtra-upload-keystore.jks
# Password to access the upload keystore
PHISHGUARD_KEYSTORE_PASSWORD=phishtra123
# Key alias name within the keystore
PHISHGUARD_KEY_ALIAS=phishtra-upload
# Private key password within the keystore
PHISHGUARD_KEY_PASSWORD=phishtra123


# ------------------------------------------------------------------------------
# 4. DESKTOP TAURI RUNTIME (apps/desktop/)
# ------------------------------------------------------------------------------

# Tauri dev server URL for HMR
TAURI_DEV_URL=http://localhost:1420
# Desktop frontend build output directory
TAURI_DIST_DIR=../dist
```

---

### 2.2 Global Runtime Variables, Configurations & Flag Behaviors

#### 2.2.1 Shared Rust Core (`crates/`)
- **`SCANNER` (Mutex Singleton in `pg-ffi/src/ffi.rs`)**:
  A thread-safe global `Mutex<Option<Scanner<NoModelScoreProvider>>>` holding the active scanner instance for native platforms (Android JNI, iOS, Desktop). Lazily initialized via `pg_init_scanner()` or `pg_init_scanner_with_rules()`.
- **`SCANNER` (Static Option in `pg-ffi/src/wasm.rs`)**:
  Single-threaded `static mut SCANNER: Option<Scanner<NoModelScoreProvider>>` optimized for WebAssembly execution. Thread safety is guaranteed by the single-threaded nature of browser JavaScript execution threads.
- **`ScannerConfig` Defaults**:
  - `max_input_length`: `8192` bytes. URLs exceeding this return `ScanError::InputInvalid`.
  - `include_url_representations`: `true`. Attaches both `NormalizedUrl` and `ParsedUrl` to `ScanResult`.
  - `record_duration`: `true`. Captures wall-clock execution time in milliseconds via `web_time::Instant`.
- **`MAX_URL_LENGTH` Constant**:
  Strictly set to `8192` across `pg-url` and `pg-core` to prevent regex backtracking attacks and unbounded memory consumption.

#### 2.2.2 Backend Licensing Service (`backend/licensing-service/`)
- **`settings` Singleton (`src/config.py`)**:
  An immutable instance of Pydantic `Settings(BaseSettings)` instantiated on module import. Environment variables prefixed with `PG_LICENSING_` automatically populate matching attributes.
- **`limiter` Singleton (`src/rate_limit.py`)**:
  A SlowAPI rate-limiter instance keyed by client IP (`get_remote_address`). Custom headers `X-Forwarded-For` are honored behind reverse proxies.
- **Application Lifespan (`src/main.py::lifespan`)**:
  Runs on startup: logs environment, invokes `init_db()` to construct tables if absent (`create_all` for SQLite development, Alembic migrations in production). Shuts down connection pools gracefully on exit.

#### 2.2.3 Browser Extension (`apps/browser-extension/`)
- **Background Worker State (`background/index.ts`)**:
  - `tabThreatCounts`: `Map<number, number>` mapping Chrome tab IDs to active detected high/critical threat counts. Controls browser action badge color and numeric text.
  - `notifiedUrlHashes`: `Map<number, Set<string>>` tracking SHA-256 hashes of URLs already alerted to the user to prevent notification spam on infinite-scroll pages.
  - `tabThreatDetails`: `Map<number, Array<{ url, riskLevel, normalizedHost }>>` storing threat context for rendering the popup UI on active tabs.
- **Content Script State (`content/index.ts`)**:
  - `domBatcher`: Singleton orchestrating DOM mutations using `requestAnimationFrame`. Batches element creations and style updates, preventing browser layout recalculation cascades.
  - `SeenUrlSet`: In-memory Bloom/Set filter tracking all processed URLs within a tab session to avoid duplicate scanning of existing anchors.
  - `StreamedResultAccumulator`: Handles chunked delivery of scan results (batches of 5 with 50ms pauses) to maintain a steady 60fps UI.

#### 2.2.4 Android Client (`apps/android/`)
- **`AppDatabase` Singleton (`com.phishguard.data.AppDatabase`)**:
  Room SQLite database singleton (`Phishtra.db`, version 4) backed by destructive migration fallbacks during development and WAL (Write-Ahead Logging) mode.
- **`RustBridge` Cache (`com.phishguard.scanner.RustBridge`)**:
  A thread-safe synchronized LRU `LinkedHashMap<String, CachedScanResult>` holding up to 500 normalized URL scan results with a 5-minute (300,000ms) TTL, dramatically reducing JNI boundary crossing overhead during intensive screen monitoring.
- **`PhishGuardApp` Master Coordinator (`com.phishguard.PhishGuardApp`)**:
  Application context singleton exposing shared instances of `UrlBlockingEngine`, `VpnStatusManager`, `ScannerService`, and Room DAOs.
- **Settings Store (`com.phishguard.data.entity.SettingsEntity`)**:
  Key-value table governing feature flags:
  - `scanner_enabled`: Master scanner toggle (default `true`).
  - `screen_monitoring_enabled`: Accessibility DOM monitor (default `true`).
  - `screen_monitoring_power_save_mode`: Adaptive polling under battery saver (default `true`).
  - `threat_badge_overlay_enabled`: Floating overlay badges over suspicious apps (default `false`).
  - `notification_protection_enabled`: WhatsApp/SMS listener (default `false` until permission grant).

#### 2.2.5 Desktop Agent (`apps/desktop/`)
- **`TelemetryState` (`src-tauri/src/main.rs`)**:
  Thread-safe Tauri state holding `sysinfo::System`, `sysinfo::Networks`, previous network RX/TX counters, total files scanned counter, background scan counter, and active threat counter.
- **Clipboard Monitoring Thread**:
  Background OS thread polling system clipboard every 3 seconds (`std::thread::sleep(Duration::from_secs(3))`). Extracts URLs, performs heuristic analysis, and dispatches Tauri IPC events (`threat-detected` or `clipboard-url-detected`) to the React frontend.

---

### 2.3 Application Entry Points Summary

| Application / Crate | Entry Point File | Entry Function / Symbol | Lifecycle / Trigger |
|---|---|---|---|
| **Rust WASM Export** | `crates/pg-ffi/src/wasm.rs` | `init_scanner()`, `scan_url()`, `scan_batch_wasm()` | Loaded into Web Worker via `importScripts` or ES module |
| **Rust JNI Export** | `crates/pg-ffi/src/android_jni.rs` | `Java_com_phishtra_scanner_RustBridge_nScanUrl` | Invoked by Android JVM via `System.loadLibrary("pg_ffi")` |
| **Rust C-ABI Export** | `crates/pg-ffi/src/ffi.rs` | `pg_init_scanner()`, `pg_scan_url()`, `pg_scan_batch()` | Direct dynamic/static linking from C, Swift, or Tauri |
| **Browser Background** | `apps/browser-extension/src/background/index.ts` | Top-level execution & `initializeExtension()` | Triggered on service worker spin-up by Chrome browser |
| **Browser Content** | `apps/browser-extension/src/content/index.ts` | Top-level execution & `initialize()` | Injected at `document_idle` on every matched web frame |
| **Android Application** | `apps/android/app/src/main/java/com/phishguard/PhishGuardApp.kt` | `PhishGuardApp::onCreate()` | OS application startup |
| **Android Main UI** | `apps/android/app/src/main/java/com/phishguard/MainActivity.kt` | `MainActivity::onCreate()` | User launches app icon from launcher |
| **Android VPN Service**| `apps/android/app/src/main/java/com/phishguard/vpn/PhishGuardVpnService.kt` | `onStartCommand()`, `run()` | Triggered by user starting VPN protection |
| **Android Notification**| `apps/android/app/src/main/java/com/phishguard/scanner/NotificationListenerService.kt` | `onNotificationPosted()` | Fired by Android OS upon incoming chat/SMS notifications |
| **Desktop Tauri Core** | `apps/desktop/src-tauri/src/main.rs` | `main()` | OS executable launch (Windows .exe / macOS binary) |
| **Licensing Backend** | `backend/licensing-service/src/main.py` | `main()` / `app = FastAPI(...)` | Uvicorn ASGI server startup |
| **Executive Showcase** | `apps/web-dashboard/src/main.tsx` | `ReactDOM.createRoot(...)` | Browser loads dashboard index.html |
"""

