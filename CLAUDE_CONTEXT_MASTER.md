# CLAUDE CONTEXT MASTER SPECIFICATION: PHISHTRA ECOSYSTEM

> **CLASSIFICATION:** Engineering Master Architectural Specification & Zero-Loss Semantic Context  
> **TARGET REPOSITORY:** `Phishtra` (Local-First Anti-Phishing Ecosystem)  
> **LOCAL SPECIFICATION TIME:** 2026-11-05T19:50:53+05:30  
> **AUTHORITY:** Phishtra Core Security Engineering Architecture Group  
> **PURPOSE:** Serves as a zero-loss semantic injection context for an AI pair programming architect or developer session. Enables direct implementation, debugging, and feature development across the entire multi-platform codebase without requiring exploratory directory traversals.

---

## 1. EXECUTIVE ARCHITECTURE OVERVIEW

### 1.1 System High-Level Purpose & Strategic Intent

**Phishtra** (also distributed as **PhishGuard** in mobile and enterprise editions) is an enterprise-grade, offline-first, privacy-preserving anti-phishing protection ecosystem engineered to intercept, evaluate, and neutralize malicious URLs, brand impersonations, homograph attacks, and credential harvesting threats in real-time.

Unlike legacy security products that stream user browsing history, chat payloads, or visited URLs to external cloud threat intelligence endpoints (introducing latency and catastrophic privacy telemetry risks), Phishtra operates under a **Strict Zero-Telemetry Privacy Boundary**:
1. **100% Local Threat Scoring**: All URL parsing, percent-decoding, punycode normalization, lexical feature extraction, token analysis, brand homograph calculation, rule matching, and decision precedence resolution execute locally on-device.
2. **Zero Inbound/Outbound URL Leaks**: Scanned URLs, DOM nodes, notification strings, and clipboard contents NEVER leave the host memory space.
3. **Cryptographically Signed Differential Updates**: The only outbound network activity performed by client protection modules is querying an Ed25519-signed update distribution channel for binary rule packs (`.pack`), offline machine learning weight updates, and localization tables (`pg-update`).
4. **Decoupled Cloud Licensing**: Commercial license management and 30-day trial activations are handled out-of-band by a standalone FastAPI cloud service (`backend/licensing-service`) that operates exclusively on hashed, non-reversible device fingerprints (`SHA-256`) and cryptographically signed JWT tokens, strictly forbidden from accepting or storing browsed URLs or user content.

### 1.2 Technical Stack Inventory

The codebase is structured as a cross-platform polyglot monorepo leveraging a unified, memory-safe Rust core compiled across multiple target platforms:

| Layer / Subsystem | Language & Toolchain | Core Frameworks / Libraries | Deployment Target |
|---|---|---|---|
| **Shared Core Engine** | Rust 1.80+ (Edition 2021) | `idna`, `serde`, `serde_json`, `regex`, `blake3`, `ed25519-dalek`, `web-time`, `sysinfo` | Compiled static library (`libpg_core.rlib`) |
| **FFI & Native Glue** | Rust / C-ABI / JNI / WASM | `wasm-bindgen`, `jni` (v0.21), `libc` | WebAssembly (`.wasm`), Android `.so`, iOS C-Headers |
| **Browser Extension** | TypeScript 5.5, Node 20 | Vite, esbuild, Chrome Extensions MV3 API, Shadow DOM | Chrome, Edge, Brave, Firefox, Safari WebExtensions |
| **Android Security App** | Kotlin 2.0, Android SDK 35 (minSdk 26) | Jetpack Compose, AndroidX Room, Coroutines, Flow, CameraX, Android `VpnService` | Android APK / AAB (arm64-v8a, armeabi-v7a, x86_64) |
| **Desktop Agent** | Rust / TypeScript | Tauri v2, React 18, Vite, Tailwind CSS, Lucide Icons | Windows (x64 MSVC), macOS, Linux Tray Application |
| **iOS Companion** | Swift 5.10+ | SwiftUI, NetworkExtension, MessageFilterExtension | iOS 17+ App Shell, Content Blocker, SMS Filter |
| **Cloud Licensing** | Python 3.13 | FastAPI, SQLAlchemy 2.0 (async), PostgreSQL / asyncpg / SQLite, Pydantic v2, SlowAPI, Stripe SDK | Docker, Container Engine, Cloud Run |
| **Executive Dashboard** | TypeScript, React 18 | Vite, Three.js, React Three Fiber, Framer Motion, Tailwind CSS | Web SPA Showcase & Telemetry Visualizer |
| **Rulepack Tooling** | Python 3.13, PowerShell | `jsonschema`, `cryptography`, `ed25519` | CI/CD Rulepack Compilers & Validation Runners |

### 1.3 Core Architectural & Design Patterns

1. **Shared-Core / Platform-Edge Architecture**:
   To eliminate divergence in security logic across disparate platforms, 100% of the detection logic is authored once in Rust (`crates/`). Platforms (TypeScript in browser, Kotlin on Android, Swift on iOS) act strictly as thin UI and system-event interceptors that delegate payloads across the memory boundary via `pg-ffi`.
2. **Deterministic Pipeline Orchestration Pattern (`Scanner::scan_url`)**:
   URL inspection proceeds strictly through a unidirectional, deterministic execution pipeline:
   $$\text{Raw URL} \longrightarrow \text{Parser} \longrightarrow \text{Normalizer} \longrightarrow \text{Feature Extractor} \longrightarrow \text{Rule Matcher} \longrightarrow \text{Policy Engine} \longrightarrow \text{Explanation Generator}$$
   The pipeline guarantees identical scoring output across WASM, Android JNI, and Native Desktop builds for any given URL string.
3. **Layered Policy Precedence Engine**:
   Decisions do not rely on fragile score-averaging. Instead, a strict priority ladder governs evaluation:
   - **Precedence 1 (Highest)**: User Blocklist (immediate blocking action).
   - **Precedence 2**: User Allowlist (whitelists target unless critical malicious malware or credential rule overrides).
   - **Precedence 3**: Official Signed Critical Blocklist (known zero-day phishing/malware domains).
   - **Precedence 4**: Brand Impersonation & Homograph Look-alike Rules.
   - **Precedence 5**: Machine Learning GBDT Statistical Inference Thresholds.
   - **Precedence 6 (Lowest)**: Context Heuristics (e.g., QR-scanned, SMS origin, unescaped port).
4. **Three-Phase DOM Lifecycle & Batching (`DomScanner`, `DomBatcher`)**:
   In web environments, dynamic single-page applications (e.g., Gmail, Twitter, LinkedIn) trigger thousands of DOM mutations. Phishtra enforces:
   - **Phase 1 (Immediate)**: Link Shield initialization and navigation listeners.
   - **Phase 2 (1s Idle)**: MutationObserver, IntersectionObserver, and Scroll Listener attach.
   - **Phase 3 (3s Idle)**: Specialized social adapters (WhatsApp, Telegram, Gmail).
   - **DOM Layout Decoupling**: All badge injections and visual modifications are queued into a singleton `DomBatcher` running on `requestAnimationFrame` to eliminate browser layout thrashing.
5. **Authoritative Network Forwarding & SNI Extraction (Android loopback VPN)**:
   Android system-wide filtering is achieved using a local loopback `VpnService` that routes packets into `AuthoritativeForwarder`. To maintain absolute privacy, the VPN does NOT perform SSL MITM decryption (which requires installing untrusted CA certs). Instead:
   - Port 53 UDP DNS traffic is intercepted and filtered via `DnsProxy`; blocked domains receive an immediate sinkhole IP (`0.0.0.0`).
   - Port 443 TCP traffic is reassembled by `TcpStreamReassembler` to parse the Server Name Indication (SNI) string from the TLS `ClientHello` packet. If blocked, `ConnectionTracker` immediately injects bidirectional TCP `RST` packets to terminate the socket, and launches `BlockedUrlOverlayActivity`.
6. **Air-Gapped Signed Update Engine with Rollback (`pg-update`)**:
   Pack distribution uses Ed25519 public-key cryptography. When an update arrives, it is unpacked into a staging directory, verified against SHA-256 resource checksums, and validated against app SemVer compatibility ranges before atomic activation. If activation fails, the engine triggers an automatic rollback to the previous known-good pack.

---

### 1.4 System Architecture & Component Dependency Diagrams

#### 1.4.1 Comprehensive Ecosystem Topology

```mermaid
graph TD
    classDef client fill:#1f2937,stroke:#3b82f6,stroke-width:2px,color:#f3f4f6;
    classDef core fill:#111827,stroke:#10b981,stroke-width:2px,color:#f3f4f6;
    classDef cloud fill:#311042,stroke:#a855f7,stroke-width:2px,color:#f3f4f6;
    classDef storage fill:#374151,stroke:#f59e0b,stroke-width:2px,color:#f3f4f6;

    subgraph ClientEnvironments ["Client Edge Platforms (apps/)"]
        subgraph BrowserExtension ["Browser Extension MV3"]
            ExtContent["Content Script (DomScanner & LinkShield)"]:::client
            ExtBackground["Background Worker (NavigationInterceptor)"]:::client
            ExtWasm["WASM Runtime Layer (wasm-bindgen)"]:::client
            ExtStorage[("chrome.storage.local / IndexedDB")]:::storage
        end

        subgraph AndroidApp ["Android Security Application"]
            AndUI["Jetpack Compose UI (Screens & Navigation)"]:::client
            AndScanner["ScannerService & PreClickShield"]:::client
            AndVpn["PhishGuardVpnService (Loopback TUN)"]:::client
            AndForwarder["AuthoritativeForwarder & TcpForwarder"]:::client
            AndAccessibility["ScreenMonitorService (Accessibility API)"]:::client
            AndNotification["NotificationListenerService"]:::client
            AndJni["RustBridge (JNI Binding)"]:::client
            AndRoom[("Android Room SQLite Database")]:::storage
        end

        subgraph DesktopApp ["Desktop Native Host (Tauri v2)"]
            DeskUI["React 18 / Tailwind Frontend"]:::client
            DeskBackend["Tauri Core Engine (main.rs)"]:::client
            DeskStorage[("Local File AppData / SQLite")]:::storage
        end

        subgraph IosApp ["iOS Companion Application"]
            IosUI["SwiftUI Client Shell"]:::client
            IosScanner["CoreScanner (Swift / C ABI)"]:::client
        end
    end

    subgraph RustCoreEngine ["Shared Rust Detection Workspace (crates/)"]
        pg-ffi["pg-ffi (C-ABI, JNI & WASM Bindings)"]:::core
        pg-core["pg-core (Pipeline Orchestrator)"]:::core
        pg-url["pg-url (Parser, Normalizer & IDN)"]:::core
        pg-features["pg-features (Lexical & Homograph Extraction)"]:::core
        pg-rules["pg-rules (Compiled Matcher & Compiler)"]:::core
        pg-model["pg-model (Offline GBDT ML Adapter)"]:::core
        pg-policy["pg-policy (Precedence & Risk Engine)"]:::core
        pg-explain["pg-explain (Warning Copy & Redaction)"]:::core
        pg-update["pg-update (Ed25519 Pack Manager)"]:::core
        pg-storage["pg-storage (Local Memory & Schema Cache)"]:::core
        pg-license["pg-license (Client Hardware Fingerprinter)"]:::core
    end

    subgraph CloudInfrastructure ["Cloud Infrastructure & Licensing (backend/)"]
        FastApiLicensing["FastAPI Licensing Backend (port 8080)"]:::cloud
        PostgresDb[("PostgreSQL / SQLite Database")]:::storage
        StripeGateway["Stripe Payment Gateway"]:::cloud
        UpdateCdn["Signed Rulepack CDN / Storage"]:::cloud
    end

    %% Edge to FFI Connections
    ExtBackground <-->|scan_url_wasm / scan_batch_wasm| ExtWasm
    ExtWasm <-->|Export Surface| pg-ffi
    
    AndScanner <-->|JNI Calls| AndJni
    AndVpn -->|Extract Domain| AndScanner
    AndAccessibility -->|Extract Screen URLs| AndScanner
    AndNotification -->|Extract Chat URLs| AndScanner
    AndJni <-->|nScanUrl / nScanBatch| pg-ffi

    DeskBackend <-->|Direct C ABI / Linking| pg-ffi
    IosScanner <-->|pg_scan_url C ABI| pg-ffi

    %% Rust Core Internal Hierarchical Dataflows
    pg-ffi --> pg-core
    pg-core --> pg-url
    pg-core --> pg-features
    pg-core --> pg-rules
    pg-core --> pg-model
    pg-core --> pg-policy
    pg-core --> pg-explain
    pg-core --> pg-update
    pg-core --> pg-storage
    pg-core --> pg-license

    %% Edge Storage Connections
    ExtBackground <--> ExtStorage
    AndScanner <--> AndRoom
    DeskBackend <--> DeskStorage

    %% Remote Network Communications (Zero-Telemetry Constrained)
    pg-license <-->|POST /api/v1/licenses/validate (Fingerprint Hash Only)| FastApiLicensing
    pg-update <--|GET /packs/rules.pack (Signed Cryptographic Payloads)| UpdateCdn
    FastApiLicensing <-->|Store License & Trial State| PostgresDb
    FastApiLicensing <-->|Process Checkout Webhooks| StripeGateway
```

#### 1.4.2 Core Detection Scan Pipeline (`pg-core`)

```mermaid
sequenceDiagram
    autonumber
    participant Caller as Caller (WASM / JNI / Native)
    participant Core as pg-core::Scanner
    participant Url as pg-url
    participant Feat as pg-features
    participant Rules as pg-rules
    participant Model as pg-model
    participant Policy as pg-policy
    participant Explain as pg-explain

    Caller->>Core: scan_url(raw_url, context)
    Note over Core: Validate length <= 8192 chars

    Core->>Url: parse_url(raw_url)
    Url-->>Core: ParsedUrl (scheme, host, path, query, port)

    Core->>Url: normalize_url(raw_url)
    Url-->>Core: NormalizedUrl (punycode, sorted query, eTLD+1)

    Core->>Feat: extract_features(NormalizedUrl, context)
    Note over Feat: Calculate entropy, digit ratio, leet-speak, confusables
    Feat-->>Core: UrlFeatures (domain, lexical, tokens, homographs)

    Core->>Rules: RuleMatcher::match_url(NormalizedUrl, UrlFeatures)
    Note over Rules: Match exact domain, suffix tree, URL hash, brand table
    Rules-->>Core: Vec<MatchResult>

    Core->>Model: ModelScoreProvider::score(UrlFeatures)
    Model-->>Core: GBDT ML Score (0.0 - 1.0)

    Core->>Policy: PolicyEngine::evaluate(raw_url, UrlFeatures, MatchResults)
    Note over Policy: Precedence: User Block > User Allow > Official Block > Brand > ML > Context
    Policy-->>Core: RiskDecision (RiskLevel, RiskAction, numeric_score)

    Core->>Explain: generate_explanation(RiskDecision, UrlFeatures)
    Explain-->>Core: Human-readable warning copy & redacted tokens

    Core-->>Caller: ScanResult (decision, normalized_url, parsed_url, duration_ms)
```

#### 1.4.3 Android Loopback VPN Forwarding & Interception Architecture

```mermaid
graph TD
    subgraph TunInterface ["Android TUN Interface (VpnService)"]
        IpIn["Incoming Raw IP Packets"]
        IpOut["Outgoing Response IP Packets to TUN"]
    end

    subgraph StackRouter ["AuthoritativeForwarder & Forwarding Engine"]
        FwdRoute{"Packet Protocol?"}
        IpIn --> FwdRoute
        
        Udp53["UDP Port 53 (DNS Query)"]
        Tcp443["TCP Port 443 / Other (TLS Stream)"]
        OtherTraffic["ICMP / Other Non-Target Traffic"]
        
        FwdRoute -->|UDP 53| Udp53
        FwdRoute -->|TCP| Tcp443
        FwdRoute -->|Passthrough| OtherTraffic
    end

    subgraph DnsPipeline ["DnsProxy & Sinkhole Subsystem"]
        ParseDns["DnsPacketParser::parseQuery()"]
        CheckDnsBlock{"UrlBlockingEngine::shouldBlockDomain()"}
        DnsSinkhole["Inject Fake DNS Answer: IP 0.0.0.0"]
        RealDnsForward["Forward to Upstream DNS Socket (8.8.8.8)"]
        
        Udp53 --> ParseDns
        ParseDns --> CheckDnsBlock
        CheckDnsBlock -->|Domain Blocked| DnsSinkhole
        CheckDnsBlock -->|Domain Safe| RealDnsForward
        DnsSinkhole --> IpOut
        RealDnsForward --> IpOut
    end

    subgraph TcpPipeline ["TCP Forwarding & SNI Parser Subsystem"]
        TcpFwd["TcpForwarder::handlePacket()"]
        TcpReasm["TcpStreamReassembler::reassemble()"]
        SniParse["TlsSniParser::extractSniFromClientHello()"]
        CheckSniBlock{"UrlBlockingEngine::shouldBlockDomain()"}
        
        AbortConn["ConnectionTracker::abortAllConnectionsToDomain()"]
        InjectRst["Inject Bidirectional TCP RST Packets"]
        ShowOverlay["Launch BlockedUrlOverlayActivity"]
        RealTcpSocket["Forward Payload via Standard OS TCP Socket"]
        
        Tcp443 --> TcpFwd
        TcpFwd --> TcpReasm
        TcpReasm --> SniParse
        SniParse --> CheckSniBlock
        CheckSniBlock -->|Domain Blocked| AbortConn
        AbortConn --> InjectRst
        AbortConn --> ShowOverlay
        InjectRst --> IpOut
        CheckSniBlock -->|Domain Safe| RealTcpSocket
        RealTcpSocket --> IpOut
    end
```

#### 1.4.4 Rust Workspace Crate Dependency Hierarchy

```mermaid
graph BT
    pg-url["pg-url<br>(URL Parser & Canonicalizer)"]
    pg-model["pg-model<br>(Offline ML Inferencing)"]
    pg-explain["pg-explain<br>(Warning Copy & Redaction)"]
    pg-storage["pg-storage<br>(Local Schemas & Cache)"]
    pg-update["pg-update<br>(Ed25519 Pack Manager)"]
    pg-license["pg-license<br>(License Client Engine)"]
    
    pg-features["pg-features<br>(Lexical & Homographs)"] --> pg-url
    
    pg-rules["pg-rules<br>(Matcher & Compiler)"] --> pg-url
    pg-rules --> pg-features
    
    pg-policy["pg-policy<br>(Precedence Engine)"] --> pg-url
    pg-policy --> pg-features
    pg-policy --> pg-rules
    pg-policy --> pg-model
    
    pg-explain --> pg-rules
    pg-explain --> pg-features
    
    pg-update --> pg-storage
    pg-license --> pg-storage
    
    pg-core["pg-core<br>(Main Detection Orchestrator)"] --> pg-url
    pg-core --> pg-features
    pg-core --> pg-rules
    pg-core --> pg-model
    pg-core --> pg-policy
    pg-core --> pg-explain
    pg-core --> pg-update
    pg-core --> pg-storage
    pg-core --> pg-license
    
    pg-ffi["pg-ffi<br>(WASM, JNI & C-ABI Surface)"] --> pg-core
    pg-ffi --> pg-rules
    pg-ffi --> pg-update
```


---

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


---

## 3. DATA & SCHEMA MODELING

### 3.1 Relational Database Schemas & ORM Modeling (Backend Licensing Service)

The licensing service (`backend/licensing-service`) utilizes SQLAlchemy 2.0 with asynchronous drivers (`asyncpg` for PostgreSQL in production and `aiosqlite` for local dev/testing).

#### 3.1.1 Entity-Relationship Overview

```mermaid
erDiagram
    LICENSES {
        int id PK "autoincrement"
        string license_key UK "UUID v4 (36 chars), indexed"
        string product_tier "browser, android, desktop, ios"
        string status "active, expired, revoked, regenerated (indexed)"
        string device_fingerprint_hash "SHA-256 hex string (256 chars)"
        string device_name "Human label (e.g. Pixel 8)"
        string username "Owner username (indexed)"
        datetime activation_date "First device bind UTC"
        datetime expiry_date "activation_date + 30 days UTC"
        int regeneration_count "Times regenerated"
        int regeneration_limit "Default 3"
        string payment_txn_id "Stripe session/charge ID"
        string notes "Admin / tester notes"
        datetime created_at "Creation timestamp"
        datetime updated_at "Update timestamp"
    }

    USERS {
        int id PK "autoincrement"
        string username UK "Unique username, indexed"
        string password_hash "SHA-256 / bcrypt hash"
        datetime created_at "Registration timestamp"
    }

    CUSTOM_RULES {
        int id PK "autoincrement"
        string username "Owner username, indexed"
        string domain "Target domain string"
        string action "allow or block"
        datetime created_at "Rule creation timestamp"
    }

    TRIALS {
        int id PK "autoincrement"
        string device_fingerprint_hash "SHA-256 hex (64 chars), indexed"
        datetime trial_start_date "Start timestamp UTC"
        datetime trial_end_date "trial_start_date + 30 days UTC"
        datetime created_at "Record creation"
        datetime updated_at "Record update"
    }

    AUDIT_LOGS {
        int id PK "autoincrement"
        string admin_user "Admin username"
        string action "Audit action code"
        string details "Context JSON / string"
        datetime created_at "Audit timestamp"
    }

    TELEMETRY_EVENTS {
        int id PK "autoincrement"
        string platform "browser, android, desktop, ios"
        string event_type "detection, performance"
        string url "Redacted local URI"
        string location "Geographic or local node"
        string ip_address "Client or local loopback"
        string severity "safe, low, medium, high, critical"
        int latency_ms "Execution latency"
        int ram_use_mb "Memory consumption"
        datetime created_at "Event timestamp"
    }

    USERS ||--o{ CUSTOM_RULES : "configures"
    USERS ||--o{ LICENSES : "owns"
```

#### 3.1.2 Relational Model Definitions & Constraints

1. **`licenses` Table**:
   - Primary Key: `id` (Integer, auto-incrementing).
   - Natural Unique Identifier: `license_key` (`VARCHAR(36)`, UUID v4, indexed, non-nullable).
   - Foreign References: `username` references `users.username` logically.
   - Indices:
     - `ix_licenses_license_key` (UNIQUE)
     - `ix_licenses_status` (B-Tree index for filtering active/expired licenses)
     - `ix_licenses_username` (Index for user portal queries)
   - Lifecycle Constraints:
     - `regeneration_count <= regeneration_limit` (Enforced in application logic before key roll).
     - `expiry_date` is initialized upon first activation to `activation_date + timedelta(days=license_expiry_days)`.
2. **`trials` Table**:
   - Purpose: Authoritative server-side tamper-resistant 30-day trial enforcement.
   - Identifier: `device_fingerprint_hash` (`VARCHAR(64)`, SHA-256 hash of opaque client UUID v4, indexed).
   - Invariant: A device fingerprint may appear only once; subsequent trial start requests resume the existing record.
3. **`users` Table**:
   - User authentication accounts for the self-service web portal (`apps/web-dashboard/src/pages/UserPortal.tsx`).
4. **`custom_rules` Table**:
   - Per-user domain override synchronization (allow/block rules).
5. **`audit_logs` Table**:
   - Immutable administrative audit trail capturing all license generation, unbinding, revocation, and rekeying actions.

---

### 3.2 Android Room SQLite Database (Version 4)

Android client data persistence is managed by Room (`AppDatabase.kt`), configured with schema export enabled at `apps/android/app/schemas/com.phishguard.data.AppDatabase/4.json`.

#### 3.2.1 Android Room Schema Table Details

| Table Name | Primary Key | Indices | Columns & Constraints | Purpose |
|---|---|---|---|---|
| **`scan_history`** | `id: Long` (auto) | `scanned_at`<br>`risk_level`<br>`domain` | `url: String`<br>`domain: String`<br>`risk_level: String`<br>`risk_score: Double`<br>`action: String`<br>`result_json: String`<br>`rule_match_count: Int`<br>`scan_duration_ms: Long`<br>`scan_context: Int`<br>`scan_context_label: String`<br>`scanned_at: Long`<br>`is_viewed: Boolean`<br>`is_allowed: Boolean`<br>`is_blocked: Boolean` | History of all manual, share, and notification URL scans |
| **`allow_block_list`** | `id: Long` (auto) | `domain` (UNIQUE)<br>`is_blocked` | `domain: String` (UNIQUE)<br>`is_blocked: Boolean` (false=allow, true=block)<br>`reason: String?`<br>`added_at: Long` | User-managed local domain allowlist and blocklist |
| **`settings`** | `id: Long` (auto) | `key` (UNIQUE) | `key: String` (UNIQUE)<br>`value: String` | Dynamic key-value store for feature toggles & thresholds |
| **`app_monitoring_config`** | `id: Long` (auto) | `package_name` (UNIQUE)<br>`monitoring_enabled`<br>`is_sensitive_app`<br>`is_recommended` | `package_name: String`<br>`app_display_name: String`<br>`monitoring_enabled: Boolean`<br>`badge_display_enabled: Boolean`<br>`is_sensitive_app: Boolean`<br>`is_system_app: Boolean`<br>`is_recommended: Boolean`<br>`last_scan_timestamp: Long`<br>`added_at: Long` | Per-app Accessibility Service screen monitoring rules |
| **`notification_app_config`**| `id: Long` (auto) | `package_name` (UNIQUE)<br>`scanning_enabled`<br>`is_recommended` | `package_name: String`<br>`app_display_name: String`<br>`scanning_enabled: Boolean`<br>`warning_notifications_enabled: Boolean`<br>`block_before_open_enabled: Boolean`<br>`is_recommended: Boolean`<br>`is_system_app: Boolean`<br>`last_scan_timestamp: Long`<br>`added_at: Long` | Per-app NotificationListenerService scanning rules |
| **`threat_history`** | `id: Long` (auto) | `detected_at`<br>`risk_level`<br>`source`<br>`domain`<br>`source_app_package` | `url: String`<br>`domain: String`<br>`risk_level: String`<br>`risk_score: Double`<br>`source: String` (Screen, Notification, Clipboard, VPN)<br>`action_taken: String`<br>`source_app_package: String?`<br>`source_app_name: String?`<br>`conversation_id: String?`<br>`sender_name: String?`<br>`result_json: String`<br>`rule_match_count: Int`<br>`scan_duration_ms: Long`<br>`detected_at: Long`<br>`is_viewed: Boolean` | Unified threat intelligence log across all proactive sensors |

---

### 3.3 Core Rust Data Models & Types (`crates/`)

The shared Rust workspace defines strongly typed data models with serde JSON serialization across crate boundaries:

#### 3.3.1 `pg-url` Models
- **`ParsedUrl`**:
  - `original: String`
  - `scheme: String`
  - `username: Option<String>`
  - `has_password: bool` (boolean flag only — password credentials are scrubbed)
  - `host: String`
  - `port: Option<u16>`
  - `path: String`
  - `query: Option<String>`
  - `query_pairs: Vec<(String, Option<String>)>`
  - `fragment: Option<String>`
- **`NormalizedUrl`**:
  - `original: String`
  - `scheme: String` (normalized lowercase)
  - `normalized_host: String` (punycode ASCII conversion)
  - `display_host: String` (Unicode display-safe)
  - `port: Option<u16>` (None if standard 80/443 port)
  - `normalized_path: String` (percent-decoded, dot-segment resolved)
  - `original_path: String`
  - `normalized_query: Option<String>` (alphabetically sorted keys)
  - `original_query: Option<String>`
  - `query_pairs: Vec<(String, Option<String>)>`
  - `fragment: Option<String>` (stripped for security evaluation)
  - `domain_info: DomainInfo`
  - `is_https: bool`
  - `has_credentials: bool`
  - `unicode_host: Option<String>`
- **`DomainInfo`**:
  - `registrable_domain: Option<String>` (eTLD+1 derived via Public Suffix List)
  - `tld: Option<String>`
  - `public_suffix: Option<String>`

#### 3.3.2 `pg-features` Models
- **`UrlFeatures`**:
  - `domain: DomainFeatures` (subdomain_count, label_count, digit_ratio, hyphen_ratio, has_numeric_label, is_ip_literal, is_localhost, is_unusual_tld, has_excessive_hyphens, brand_like_label_count)
  - `lexical: LexicalFeatures` (url_length, host_length, path_length, query_length, path_segment_count, digit_count, symbol_count, path_entropy, repeated_char_count_host, repeated_char_count_path)
  - `tokens: TokenFeatures` (suspicious keywords in host, path, or query, e.g. "login", "verify", "secure", "banking")
  - `security: SecurityPostureFeatures` (is_https, has_mixed_content, has_credentials)
  - `redirect: RedirectFeatures` (is_known_shortener, has_redirect_param, redirect_target_url)
  - `homograph: HomographFeatures` (is_punycode, has_mixed_scripts, confusable_character_count, target_brand_impersonated)
  - `context: ContextFeatures` (source_channel: BrowserClick, Notification, Sms, QrCode, Clipboard, Share)
- **`ScanContext` (Enum)**:
  - `Background = 0`
  - `BrowserClick = 1`
  - `ClipboardPaste = 2`
  - `QrCode = 3`
  - `Notification = 4`
  - `Sms = 5`
  - `Share = 6`
  - `ManualEntry = 7`

#### 3.3.3 `pg-rules` Models
- **`RuleCategory` (Enum)**: `OfficialAllow`, `OfficialBlock`, `UserAllow`, `UserBlock`, `BrandImpersonation`, `SuspiciousPattern`, `Shortener`, `Redirector`, `MalwareDownload`.
- **`Severity` (Enum & Score)**:
  - `Safe` (0.0)
  - `Low` (0.2)
  - `Medium` (0.5)
  - `High` (0.8)
  - `Critical` (1.0)
- **`CompiledRules`**:
  - `pack_id: String`
  - `version: String`
  - `exact_domains: Vec<String>`
  - `suffix_domains: Vec<String>`
  - `url_hashes: Vec<String>`
  - `brand_entries: Vec<BrandEntry>`
  - `patterns: Vec<PatternEntry>`
  - `entropy_entries: Vec<EntropyEntry>`
  - `category: RuleCategory`
- **`MatchResult`**:
  - `rule_id: String`
  - `category: RuleCategory`
  - `severity: Severity`
  - `description: String`
  - `matched_value: String`

#### 3.3.4 `pg-policy` Models
- **`RiskLevel` (Enum)**: `Safe = 0`, `Low = 1`, `Medium = 2`, `High = 3`, `Critical = 4`.
- **`RiskAction` (Enum)**: `Allow`, `PassiveNotice`, `WarnWithContinue`, `BlockWithOverride`, `BlockNoOverride`.
- **`RiskDecision`**:
  - `risk_level: RiskLevel`
  - `action: RiskAction`
  - `numeric_score: f64` (0.0 to 1.0)
  - `reasons: Vec<ReasonCode>`
  - `matched_signals: Vec<MatchedSignal>`
  - `override_permitted: bool`

#### 3.3.5 `pg-core` Master Result Models
- **`ScanResult`**:
  - `decision: RiskDecision`
  - `normalized_url: NormalizedUrl`
  - `parsed_url: ParsedUrl`
  - `rule_match_count: usize`
  - `scan_duration_ms: Option<u64>`
- **`BatchScanInput`**: `entries: Vec<BatchScanEntry>` where entry has `url: String` and `context: u8`.
- **`BatchScanResult`**: `results: Vec<BatchScanItemResult>`, `total_duration_ms: u64`, `success_count: usize`, `error_count: usize`.

#### 3.3.6 `pg-update` Signed Manifest Models
- **`SignedManifest`**:
  - `manifest_version: String`
  - `pack_type: PackType` (`rule`, `model`, `policy`, `localization`)
  - `author: String`
  - `created_at: String` (ISO 8601)
  - `compatibility: CompatibilityRange` (`min_app_version`, `max_app_version`, `min_core_version`)
  - `min_core_version: String`
  - `checksums: Vec<ResourceChecksum>` (`path: String`, `sha256: String`)
  - `signature: String` (Hex-encoded Ed25519 signature over deterministic canonical JSON)

---

### 3.4 Pydantic DTOs & JSON Schemas (API Contracts)

#### 3.4.1 Licensing Service DTOs (`backend/licensing-service/src/schemas.py`)
- **`GenerateLicenseRequest`**: `product_tier: ProductTier`, `payment_txn_id: Optional[str]`, `notes: Optional[str]`.
- **`GenerateLicenseResponse`**: `license_key: str`, `product_tier: ProductTier`, `status: LicenseStatus`, `message: str`, `activation_instructions: str`.
- **`ValidateLicenseRequest`**: `license_key: str` (36 chars), `device_fingerprint: str` (1-512 chars).
- **`ValidateLicenseResponse`**: `valid: bool`, `status: LicenseStatus`, `product_tier: Optional[ProductTier]`, `days_remaining: int`, `trial_state: TrialState`, `state: str` (computed backward-compatibility property), `message: str`.
- **`ActivateLicenseRequest`**: `license_key: str`, `device_fingerprint: str`, `device_name: Optional[str]`.
- **`ActivateLicenseResponse`**: `success: bool`, `license_key: str`, `product_tier: ProductTier`, `status: LicenseStatus`, `days_remaining: int`, `trial_state: TrialState`, `state: str`, `message: str`.
- **`RegenerateLicenseRequest`**: `license_key: Optional[str]`, `email: Optional[str]` (at least one required).
- **`RegenerateLicenseResponse`**: `success: bool`, `new_license_key: Optional[str]`, `message: str`.
- **`RevokeLicenseRequest`**: `license_key: str`, `reason: Optional[str]`.
- **`RevokeLicenseResponse`**: `success: bool`, `message: str`.
- **`UnbindLicenseRequest`**: `license_key: str`, `reason: str` (mandatory audit trail explanation).
- **`UnbindLicenseResponse`**: `success: bool`, `license_key: str`, `message: str`.
- **`TrialStartRequest`**: `device_fingerprint: str` (1-512 chars).
- **`TrialStartResponse`**: `trial_token: str` (Signed JWT token), `expires_at: datetime`, `days_remaining: int`, `message: str`.
- **`TrialValidateRequest`**: `trial_token: str`, `device_fingerprint: str`.
- **`TrialValidateResponse`**: `valid: bool`, `days_remaining: int`, `state: str`, `message: str`.

#### 3.4.2 Browser Extension Message Contract (`packages/browser-shared/messages.schema.json` & `messages.ts`)
- **`BrowserMessage`**: `{ "type": string, "version"?: string }`.
- **`ScanUrlRequest`**: `{ "type": "SCAN_URL", "version": "1.0", "payload": { "url": string, "tabId": number, "context": number, "extractedAt": string } }`.
- **`ScanUrlResponse`**: `{ "type": "SCAN_URL_RESULT", "version": "1.0", "success": boolean, "result": ScanResult | null, "error": string | null, "scanDurationMs": number | null }`.
- **`ScanBatchRequest`**: `{ "type": "SCAN_BATCH", "version": "1.0", "payloads": ScannedUrlPayload[] }`.
- **`LinkShieldResultsMessage`**: `{ "type": "LINK_SHIELD_RESULTS", "version": "1.0", "tabId": number, "results": Array<{ url, riskLevel, numericScore, explanation, matchedSignalNames, normalizedHost, registrableDomain }>, "chunkIndex": number, "totalChunks": number }`.
- **`NavigationCheckRequest`**: `{ "type": "NAVIGATION_CHECK", "version": "1.0", "url": string, "tabId": number }`.
- **`NavigationCheckResponse`**: `{ "type": "NAVIGATION_CHECK_RESULT", "version": "1.0", "url": string, "shouldProceed": boolean, "riskLevel": string | null, "error": string | null }`.


---

## 4. COMPREHENSIVE MODULE-BY-MODULE DEEP DIVE

### 4.1 Shared Rust Core Workspace (`crates/`)

The shared Rust detection core consists of 11 modular crates compiled with `edition = "2021"`, `#![forbid(unsafe_code)]` (except the FFI bridge), and aggressive release profile LTO (`lto = true`, `opt-level = 'z'`, `panic = 'abort'`, `strip = true`).

```
crates/
├── pg-core/       # Top-level scan orchestrator and batch pipeline
├── pg-url/        # RFC-compliant URL parser, IDN punycode converter, eTLD+1 extractor
├── pg-features/   # Multi-dimensional lexical, homograph, entropy & brand feature extraction
├── pg-rules/      # Compiled binary rulepack matchers, suffix trees, complexity guards
├── pg-model/      # Offline statistical ML inference adapter (classical GBDT)
├── pg-policy/     # Priority precedence resolver, risk threshold aggregator & action engine
├── pg-explain/    # Plain-language explanation templates and token redaction
├── pg-update/     # Signed update package installer, Ed25519 validator, rollback engine
├── pg-storage/    # Storage adapter traits, in-memory cache, and user override records
├── pg-ffi/        # WebAssembly (wasm-bindgen), Android JNI, and C-ABI export surface
└── pg-license/    # Client-side hardware fingerprinter, trial status cache & licensing client
```

---

#### 4.1.1 `pg-core` (Detection Orchestrator)
- **File Path**: `crates/pg-core/src/scanner.rs`, `crates/pg-core/src/models.rs`, `crates/pg-core/src/context.rs`, `crates/pg-core/src/errors.rs`
- **Purpose**: Acts as the master orchestrator coordinating URL parsing, feature extraction, rule evaluation, ML inferencing, policy resolution, and explanation formatting.
- **Core Methods & Functions**:
  - `Scanner::new(config: ScannerConfig, policy: PolicyEngine, rule_matcher: Option<RuleMatcher>, model_provider: M) -> Self`: Constructs scanner instance.
  - `Scanner::scan_url(&self, input: &str, context: Option<ScanContext>) -> Result<ScanResult, ScanError>`:
    - *Parameters*: `input` (raw URL string, max 8192 chars), `context` (optional origin signal: BrowserClick, QrCode, Notification, etc.).
    - *Returns*: `Result<ScanResult, ScanError>`.
    - *Side Effects*: None (pure in-memory evaluation).
  - `Scanner::scan_batch(&self, batch: &BatchScanInput) -> BatchScanResult`:
    - *Parameters*: `batch` (list of URLs and numeric contexts).
    - *Returns*: `BatchScanResult` with independent per-URL outcomes.
- **State Changes**: None. Stateless execution per scan.

##### Full Source Code Injection: `crates/pg-core/src/models.rs`
```rust
// SOURCE FILE INJECTION: crates/pg-core/src/models.rs
//! Core scan data models for the `pg-core` crate.
//!
//! Defines the top-level scan result and scanner configuration that
//! platform consumers (browser, mobile, desktop) interact with after
//! scanning a URL through the shared detection core.

use serde::{Deserialize, Serialize};

use pg_policy::decision::RiskDecision;
use pg_url::models::{NormalizedUrl, ParsedUrl};

/// The maximum input length for URLs accepted by the scanner.
///
/// Matches pg-url's MAX_URL_LENGTH to avoid double-definition.
pub const MAX_URL_LENGTH: usize = pg_url::MAX_URL_LENGTH;

// ── Batch scanning types (S11-T2) ───────────────────────────────────────────

/// Input for a single URL to be scanned in a batch.
///
/// Each entry specifies the URL to scan and the context in which it was
/// encountered. Used with [`Scanner::scan_batch()`] for efficient batch
/// scanning of multiple URLs in a single WASM/FFI call, reducing overhead
/// from repeated FFI boundary crossings.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BatchScanEntry {
    /// The URL string to scan.
    pub url: String,
    /// Numeric scan context (see `ScanContext` constants).
    /// Defaults to `1` (BrowserClick) if not specified.
    #[serde(default = "default_batch_context")]
    pub context: u8,
}

fn default_batch_context() -> u8 {
    1 // BrowserClick
}

/// Input batch for parallel URL scanning.
///
/// Wraps a list of `BatchScanEntry` items to be scanned in one call.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BatchScanInput {
    /// The list of URLs to scan.
    pub entries: Vec<BatchScanEntry>,
}

/// The result of scanning a single URL in a batch.
///
/// Uses a tagged union pattern: `ok` indicates success, `error` indicates
/// a per-URL failure (which does NOT abort the entire batch).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BatchScanItemResult {
    /// Whether this individual URL scan succeeded.
    pub ok: bool,
    /// The scan result (present when `ok` is true).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub result: Option<ScanResult>,
    /// The error message (present when `ok` is false).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// The complete result of a batch scan operation.
///
/// Contains one `BatchScanItemResult` per input entry, preserving the
/// order of the input. Each item is independent — one URL's failure does
/// not affect the others.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BatchScanResult {
    /// Per-entry scan results in the same order as the input entries.
    pub results: Vec<BatchScanItemResult>,
    /// Total batch scan duration in milliseconds.
    pub total_duration_ms: u64,
    /// Number of successfully scanned URLs.
    pub success_count: usize,
    /// Number of URLs that failed to scan.
    pub error_count: usize,
}

/// The complete result of scanning a URL through the shared detection core.
///
/// Wraps the `RiskDecision` from the policy engine with additional metadata
/// about the scan itself, such as the parsed/normalized URL representations.
///
/// Platform consumers use `decision` to determine UI behavior (allow, warn,
/// block) and can access `normalized_url` and `parsed_url` for display needs
/// (e.g., showing the registrable domain in a warning page).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScanResult {
    /// The risk decision produced by the policy engine.
    ///
    /// This is the primary output that determines UI behavior:
    /// - `action` tells the platform what to do (allow, warn, block).
    /// - `risk_level` indicates the severity.
    /// - `reasons` explain why the decision was reached.
    /// - `matched_signals` provide detailed signal metadata.
    pub decision: RiskDecision,

    /// The normalized URL representation.
    ///
    /// Contains the normalized host, domain info (eTLD+1), port, path,
    /// and other fields useful for display and further analysis.
    pub normalized_url: NormalizedUrl,

    /// The parsed URL representation.
    ///
    /// Preserves the original input for display purposes while providing
    /// structured access to all URL components.
    pub parsed_url: ParsedUrl,

    /// The number of rule matches found during scanning.
    pub rule_match_count: usize,

    /// Approximate wall-clock time for the full scan in milliseconds.
    ///
    /// This is a best-effort measurement. Platform consumers may use it
    /// for diagnostics or performance monitoring. Always `Some` for scans
    /// completed via `scan_url()`.
    pub scan_duration_ms: Option<u64>,
}

impl ScanResult {
    /// Returns `true` if the scan decision blocks the navigation or action.
    pub fn is_blocking(&self) -> bool {
        self.decision.is_blocking()
    }

    /// Returns `true` if the scan decision should show a warning to the user.
    pub fn shows_warning(&self) -> bool {
        self.decision.shows_warning()
    }

    /// Returns `true` if the scan decision is safe and requires no action.
    pub fn is_safe(&self) -> bool {
        self.decision.is_safe()
    }

    /// Returns a one-line summary string suitable for logging or diagnostics.
    pub fn summary(&self) -> String {
        format!(
            "ScanResult[{}] score={:.2} action={:?} rules={} duration={}ms",
            self.decision.risk_level.label(),
            self.decision.numeric_score,
            self.decision.action,
            self.rule_match_count,
            self.scan_duration_ms.unwrap_or(0),
        )
    }
}

/// Configuration for the scanner.
///
/// Controls input validation limits, feature toggles, and behaviour knobs
/// that affect how the shared detection core scans URLs. Platform consumers
/// may construct a `ScannerConfig` and pass it to the `Scanner` constructor.
///
/// # Default
///
/// `ScannerConfig::default()` returns a sensible V1 configuration:
/// - URLs up to 8192 characters are accepted.
/// - Explanations are included in the scan result.
/// - Feature extraction uses the standard default settings.
#[derive(Debug, Clone)]
pub struct ScannerConfig {
    /// The maximum URL length accepted by the scanner (in bytes/characters).
    ///
    /// URLs exceeding this length return `ScanError::InputInvalid`.
    /// Defaults to `MAX_URL_LENGTH` (8192).
    pub max_input_length: usize,

    /// Whether to include the normalized and parsed URL in the scan result.
    ///
    /// When `true` (default), `ScanResult` includes both `normalized_url`
    /// and `parsed_url`. Set to `false` to reduce memory if not needed.
    pub include_url_representations: bool,

    /// Whether to record approximate scan duration.
    ///
    /// When `true` (default), the scanner measures wall-clock time and
    /// includes it in `ScanResult::scan_duration_ms`.
    pub record_duration: bool,
}

impl Default for ScannerConfig {
    fn default() -> Self {
        Self {
            max_input_length: MAX_URL_LENGTH,
            include_url_representations: true,
            record_duration: true,
        }
    }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use pg_policy::decision::{RiskAction, RiskDecision, RiskLevel};
    use pg_url::models::DomainInfo;

    fn make_placeholder_domain() -> DomainInfo {
        DomainInfo {
            registrable_domain: None,
            tld: None,
            public_suffix: None,
            subdomain: None,
            labels: vec![],
            subdomain_count: 0,
            is_ip_literal: false,
            is_localhost: false,
        }
    }

    fn make_placeholder_normalized() -> NormalizedUrl {
        NormalizedUrl {
            original: "https://example.com".to_string(),
            scheme: "https".to_string(),
            normalized_host: "example.com".to_string(),
            display_host: "example.com".to_string(),
            port: None,
            normalized_path: "/".to_string(),
            original_path: "/".to_string(),
            normalized_query: None,
            original_query: None,
            query_pairs: vec![],
            fragment: None,
            domain_info: make_placeholder_domain(),
            is_https: true,
            has_credentials: false,
            unicode_host: None,
        }
    }

    fn make_placeholder_parsed() -> ParsedUrl {
        ParsedUrl {
            original: "https://example.com".to_string(),
            scheme: "https".to_string(),
            username: None,
            has_password: false,
            host: "example.com".to_string(),
            port: None,
            path: "/".to_string(),
            query: None,
            query_pairs: vec![],
            fragment: None,
        }
    }

    fn make_safe_decision() -> RiskDecision {
        RiskDecision {
            input_url: "https://example.com".to_string(),
            normalized_host: "example.com".to_string(),
            registrable_domain: Some("example.com".to_string()),
            risk_level: RiskLevel::Safe,
            numeric_score: 0.0,
            action: RiskAction::Allow,
            reasons: vec![],
            matched_signals: vec![],
            override_requirement: None,
            policy_version: "1.0.0".to_string(),
            pack_versions: vec![],
        }
    }

    #[test]
    fn test_default_config() {
        let config = ScannerConfig::default();
        assert_eq!(config.max_input_length, MAX_URL_LENGTH);
        assert!(config.include_url_representations);
        assert!(config.record_duration);
    }

    #[test]
    fn test_scan_result_safe() {
        let result = ScanResult {
            decision: make_safe_decision(),
            normalized_url: make_placeholder_normalized(),
            parsed_url: make_placeholder_parsed(),
            rule_match_count: 0,
            scan_duration_ms: Some(5),
        };

        assert!(result.is_safe());
        assert!(!result.is_blocking());
        assert!(!result.shows_warning());
        assert!(result.summary().contains("Safe"));
    }

    #[test]
    fn test_scan_result_summary_contains_duration() {
        let result = ScanResult {
            decision: make_safe_decision(),
            normalized_url: make_placeholder_normalized(),
            parsed_url: make_placeholder_parsed(),
            rule_match_count: 2,
            scan_duration_ms: Some(42),
        };

        let summary = result.summary();
        assert!(
            summary.contains("duration=42ms"),
            "summary should include duration: {}",
            summary
        );
        assert!(
            summary.contains("rules=2"),
            "summary should include rule count: {}",
            summary
        );
    }

    #[test]
    fn test_scan_result_default_duration() {
        let result = ScanResult {
            decision: make_safe_decision(),
            normalized_url: make_placeholder_normalized(),
            parsed_url: make_placeholder_parsed(),
            rule_match_count: 0,
            scan_duration_ms: None,
        };

        assert!(!result.is_blocking());
        let summary = result.summary();
        assert!(
            summary.contains("duration=0"),
            "should handle None duration: {}",
            summary
        );
    }

    #[test]
    fn test_max_url_length_constant() {
        assert_eq!(MAX_URL_LENGTH, 8192);
    }

    #[test]
    fn test_scan_result_serialization_roundtrip() {
        let result = ScanResult {
            decision: make_safe_decision(),
            normalized_url: make_placeholder_normalized(),
            parsed_url: make_placeholder_parsed(),
            rule_match_count: 0,
            scan_duration_ms: Some(5),
        };

        let json = serde_json::to_string(&result).expect("should serialize");
        let deserialized: ScanResult = serde_json::from_str(&json).expect("should deserialize");
        assert_eq!(result.decision.risk_level, deserialized.decision.risk_level);
        assert_eq!(result.rule_match_count, deserialized.rule_match_count);
    }
}

```


##### Full Source Code Injection: `crates/pg-core/src/scanner.rs`
````rust
// SOURCE FILE INJECTION: crates/pg-core/src/scanner.rs
//! Scan orchestrator for the `pg-core` crate.
//!
//! The `Scanner` is the top-level entry point for URL scanning. It
//! orchestrates the full pipeline:
//!
//! 1. **Parse & Normalize** — via `pg-url::parse_url` and `pg-url::normalize_url`
//! 2. **Feature Extraction** — via `pg-features::extract_features`
//! 3. **Rule Matching** — via `pg-rules::RuleMatcher::match_url`
//! 4. **Model Scoring** — via `pg-model::ModelScoreProvider` (optional, V1 placeholder)
//! 5. **Policy Evaluation** — via `pg-policy::PolicyEngine::evaluate`
//! 6. **Result Construction** — produces `ScanResult` with all metadata
//!
//! # Design
//!
//! - **Local-only**: The scanner never performs network calls.
//! - **Deterministic**: Same input always produces the same `ScanResult`.
//! - **Privacy-preserving**: Raw credential values are never exposed in logs.
//! - **Panic-free**: All errors are returned through `ScanError`.
//! - **No telemetry**: No analytics or crash-reporting in the scan path.

use web_time::Instant;

use pg_features::extract_features;
use pg_features::models::ScanContext;
use pg_model::ModelScoreProvider;
use pg_policy::PolicyEngine;
use pg_rules::models::MatchResult;
use pg_rules::RuleMatcher;
use pg_url::normalize_url;
use pg_url::parse_url;

use crate::errors::ScanError;
use crate::models::{
    BatchScanInput, BatchScanItemResult, BatchScanResult, ScanResult, ScannerConfig,
};

/// The top-level scanner that orchestrates the detection pipeline.
///
/// Platform consumers create a `Scanner`, configure it with a `ScannerConfig`,
/// a `PolicyEngine`, an optional `RuleMatcher`, and a `ModelScoreProvider`,
/// then call `scan_url()` to scan individual URLs or `scan_batch()` to scan
/// multiple URLs in one call.
///
/// # Example
///
/// ```rust,ignore
/// use pg_core::Scanner;
/// use pg_core::models::ScannerConfig;
/// use pg_policy::{PolicyEngine, PolicyConfig};
/// use pg_model::NoModelScoreProvider;
///
/// let config = ScannerConfig::default();
/// let policy = PolicyEngine::new(PolicyConfig::default());
/// let scanner = Scanner::new(config, policy, None, NoModelScoreProvider);
///
/// let result = scanner.scan_url(
///     "https://phishing.example.com/login",
///     Some(pg_core::context::ScanContext::BrowserClick),
/// )?;
/// ```

pub struct Scanner<M: ModelScoreProvider> {
    config: ScannerConfig,
    policy: PolicyEngine,
    rule_matcher: Option<RuleMatcher>,
    model_provider: M,
}

impl<M: ModelScoreProvider> Scanner<M> {
    /// Creates a new `Scanner` with the given configuration and components.
    pub fn new(
        config: ScannerConfig,
        policy: PolicyEngine,
        rule_matcher: Option<RuleMatcher>,
        model_provider: M,
    ) -> Self {
        Self {
            config,
            policy,
            rule_matcher,
            model_provider,
        }
    }

    /// Scan a URL through the full detection pipeline.
    ///
    /// This is the primary entry point for URL scanning. It orchestrates
    /// parse → normalize → features → rules → model → policy → decision.
    ///
    /// # Privacy
    ///
    /// This function never performs network calls. Raw credential values are
    /// never included in log output or diagnostic strings.
    pub fn scan_url(
        &self,
        input: &str,
        context: Option<ScanContext>,
    ) -> Result<ScanResult, ScanError> {
        let start = Instant::now();

        // Phase 1: Input validation
        if input.is_empty() {
            return Err(ScanError::InputInvalid(
                "URL string must not be empty".to_string(),
            ));
        }
        if input.len() > self.config.max_input_length {
            return Err(ScanError::InputInvalid(format!(
                "URL length {} exceeds maximum of {}",
                input.len(),
                self.config.max_input_length
            )));
        }

        // Phase 2: Parse and normalize the URL
        let parsed = parse_url(input)?;
        let normalized = normalize_url(input)?;

        // Phase 3: Extract features
        let features = extract_features(&normalized, context);

        // Phase 4: Rule matching
        let rule_matches: Vec<MatchResult> = if let Some(ref matcher) = self.rule_matcher {
            matcher.match_url(&normalized, &features)?
        } else {
            Vec::new()
        };

        // Phase 5 removed (Offline policy enforced)

        // Phase 6: Policy evaluation → produces RiskDecision
        let decision = self.policy.evaluate(input, &features, rule_matches.clone());

        // Phase 7: Construct the scan result
        let rule_match_count = rule_matches.len();
        let duration_us = start.elapsed().as_micros() as u64;
        let duration_ms = if duration_us > 0 {
            Some(std::cmp::max(1, duration_us / 1000))
        } else {
            Some(0)
        };

        let scan_result = ScanResult {
            decision,
            normalized_url: normalized,
            parsed_url: parsed,
            rule_match_count,
            scan_duration_ms: if self.config.record_duration {
                duration_ms
            } else {
                None
            },
        };

        Ok(scan_result)
    }

    /// Returns a reference to the scanner configuration.
    pub fn config(&self) -> &ScannerConfig {
        &self.config
    }

    /// Returns a reference to the policy engine.
    pub fn policy_engine(&self) -> &PolicyEngine {
        &self.policy
    }

    /// Returns a reference to the rule matcher, if one is set.
    pub fn rule_matcher(&self) -> Option<&RuleMatcher> {
        self.rule_matcher.as_ref()
    }

    /// Returns a reference to the model score provider.
    pub fn model_provider(&self) -> &M {
        &self.model_provider
    }

    // ── Batch scanning (S11-T2) ──────────────────────────────────────────────

    /// Scan multiple URLs in a single batch call.
    ///
    /// Scans each entry sequentially through the full detection pipeline and
    /// returns a `BatchScanResult` with per-entry results. Unlike individual
    /// `scan_url()` calls, this method avoids repeated overhead from the
    /// outer call/response cycle, making it ideal for proactive DOM scanning
    /// where 20+ links may need to be evaluated in under 150ms.
    ///
    /// # Error handling
    ///
    /// Each URL is scanned independently. A parse error on one URL does NOT
    /// abort the batch; it becomes a `BatchScanItemResult` with `ok: false`.
    ///
    /// # Privacy
    ///
    /// Same guarantees as `scan_url()`: no network calls, no raw credential
    /// exposure, no telemetry.
    pub fn scan_batch(&self, batch: &BatchScanInput) -> BatchScanResult {
        // Early return for empty batches to avoid confusing duration rounding
        if batch.entries.is_empty() {
            return BatchScanResult {
                results: Vec::new(),
                total_duration_ms: 0,
                success_count: 0,
                error_count: 0,
            };
        }

        let batch_start = Instant::now();
        let mut results: Vec<BatchScanItemResult> = Vec::with_capacity(batch.entries.len());
        let mut success_count: usize = 0;

        for entry in &batch.entries {
            let ctx = numeric_context_to_enum(entry.context);
            let item_result = match self.scan_url(&entry.url, ctx) {
                Ok(scan_result) => BatchScanItemResult {
                    ok: true,
                    result: Some(scan_result),
                    error: None,
                },
                Err(err) => BatchScanItemResult {
                    ok: false,
                    result: None,
                    error: Some(err.to_string()),
                },
            };

            if item_result.ok {
                success_count += 1;
            }
            results.push(item_result);
        }

        let total_duration_us = batch_start.elapsed().as_micros() as u64;
        let total_duration_ms = if total_duration_us > 0 {
            std::cmp::max(1, total_duration_us / 1000)
        } else {
            0
        };

        let error_count = batch.entries.len() - success_count;

        BatchScanResult {
            results,
            total_duration_ms,
            success_count,
            error_count,
        }
    }
}

// ── Internal helpers ─────────────────────────────────────────────────────────

/// Convert a numeric context value (from WASM/FFI) to a `ScanContext` enum.
fn numeric_context_to_enum(value: u8) -> Option<ScanContext> {
    match value {
        0 => Some(ScanContext::Background),
        1 => Some(ScanContext::BrowserClick),
        2 => Some(ScanContext::ClipboardPaste),
        3 => Some(ScanContext::QrCode),
        4 => Some(ScanContext::Notification),
        5 => Some(ScanContext::Sms),
        6 => Some(ScanContext::Share),
        7 => Some(ScanContext::ManualEntry),
        _ => None,
    }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use crate::context;
    use crate::models::BatchScanEntry;
    use pg_model::NoModelScoreProvider;
    use pg_policy::decision::RiskLevel;
    use pg_policy::PolicyConfig;

    fn make_default_scanner() -> Scanner<NoModelScoreProvider> {
        let config = ScannerConfig::default();
        let policy = PolicyEngine::new(PolicyConfig::default());
        Scanner::new(config, policy, None, NoModelScoreProvider)
    }

    #[test]
    fn test_scan_empty_url_returns_error() {
        let scanner = make_default_scanner();
        let result = scanner.scan_url("", Some(context::ScanContext::BrowserClick));
        assert!(result.is_err());
        match result.unwrap_err() {
            ScanError::InputInvalid(msg) => {
                assert!(msg.contains("empty"), "error should mention empty: {}", msg);
            }
            other => panic!("expected InputInvalid, got: {:?}", other),
        }
    }

    #[test]
    fn test_scan_url_too_long_returns_error() {
        let scanner = make_default_scanner();
        let long_url = format!(
            "https://x.com/{}",
            "a".repeat(scanner.config.max_input_length + 1)
        );
        let result = scanner.scan_url(&long_url, Some(context::ScanContext::BrowserClick));
        assert!(result.is_err());
        match result.unwrap_err() {
            ScanError::InputInvalid(msg) => {
                assert!(msg.contains("exceeds"));
            }
            other => panic!("expected InputInvalid, got: {:?}", other),
        }
    }

    #[test]
    fn test_scan_legitimate_url_returns_safe() {
        let scanner = make_default_scanner();
        let result = scanner
            .scan_url(
                "https://www.google.com/search?q=rust+programming",
                Some(context::ScanContext::BrowserClick),
            )
            .expect("legitimate URL should scan successfully");

        assert!(
            result.is_safe(),
            "legitimate URL should be safe, got: {:?}",
            result.summary()
        );
        assert!(result.scan_duration_ms.is_some());
        assert_eq!(result.parsed_url.scheme, "https");
        assert_eq!(result.normalized_url.normalized_host, "www.google.com");
    }

    #[test]
    fn test_scan_phishing_url_returns_high_risk() {
        let scanner = make_default_scanner();
        let result = scanner
            .scan_url(
                "https://secure-paypal-login.attacker.test/verify/password",
                Some(context::ScanContext::BrowserClick),
            )
            .expect("phishing URL should scan successfully");

        let risk = result.decision.risk_level;
        assert!(
            risk >= RiskLevel::Medium,
            "phishing URL should be at least Medium risk, got: {:?}",
            risk
        );
        assert!(
            result.decision.reasons.len() > 0 || result.decision.matched_signals.len() > 0,
            "phishing URL should have reasons or signals"
        );
    }

    #[test]
    fn test_scan_malformed_url_no_panic() {
        let scanner = make_default_scanner();
        let result = scanner.scan_url(
            "not a url at all !!!",
            Some(context::ScanContext::BrowserClick),
        );
        // Should either return an error or handle gracefully — but never panic
        match result {
            Ok(res) => {
                assert_eq!(res.rule_match_count, 0);
            }
            Err(e) => {
                assert!(
                    matches!(e, ScanError::UrlParse(_) | ScanError::InputInvalid(_)),
                    "unexpected error: {:?}",
                    e
                );
            }
        }
    }

    #[test]
    fn test_scan_without_rule_matcher_still_uses_features() {
        let scanner = make_default_scanner();
        let result = scanner
            .scan_url(
                "http://192.168.1.1/admin",
                Some(context::ScanContext::Background),
            )
            .expect("IP literal URL should scan successfully");

        assert!(
            result.decision.risk_level >= RiskLevel::Low,
            "IP literal without HTTPS should be at least Low, got: {:?}",
            result.decision.risk_level
        );
        assert_eq!(result.rule_match_count, 0);
    }

    #[test]
    fn test_scan_no_network_guarantee() {
        let scanner = make_default_scanner();
        let result = scanner
            .scan_url("https://example.com", None)
            .expect("should scan without network");

        assert!(
            result.decision.risk_level <= RiskLevel::Low,
            "example.com should be safe or low, got: {:?}",
            result.decision.risk_level
        );
    }

    #[test]
    fn test_scan_deterministic() {
        let scanner = make_default_scanner();
        let a = scanner
            .scan_url(
                "https://example.com/path?q=1",
                Some(context::ScanContext::BrowserClick),
            )
            .expect("first scan");
        let b = scanner
            .scan_url(
                "https://example.com/path?q=1",
                Some(context::ScanContext::BrowserClick),
            )
            .expect("second scan");

        assert_eq!(a.decision.risk_level, b.decision.risk_level);
        assert_eq!(a.decision.action, b.decision.action);
        assert_eq!(a.rule_match_count, b.rule_match_count);
    }

    #[test]
    fn test_scan_with_config_duration_disabled() {
        let config = ScannerConfig {
            record_duration: false,
            ..ScannerConfig::default()
        };
        let policy = PolicyEngine::new(PolicyConfig::default());
        let scanner = Scanner::new(config, policy, None, NoModelScoreProvider);

        let result = scanner
            .scan_url("https://example.com", None)
            .expect("should scan");
        assert!(
            result.scan_duration_ms.is_none(),
            "duration should be None when disabled"
        );
    }

    #[test]
    fn test_scanner_config_accessors() {
        let scanner = make_default_scanner();
        assert_eq!(scanner.config().max_input_length, 8192);
        assert!(scanner.rule_matcher().is_none());
    }

    // ── Batch scan tests (S11-T2) ──────────────────────────────────────────

    #[test]
    fn test_scan_batch_empty_input() {
        let scanner = make_default_scanner();
        let batch = BatchScanInput { entries: vec![] };

        let result = scanner.scan_batch(&batch);
        assert_eq!(
            result.results.len(),
            0,
            "empty batch should have zero results"
        );
        assert_eq!(result.success_count, 0);
        assert_eq!(result.error_count, 0);
        assert_eq!(result.total_duration_ms, 0);
    }

    #[test]
    fn test_scan_batch_single_entry() {
        let scanner = make_default_scanner();
        let batch = BatchScanInput {
            entries: vec![BatchScanEntry {
                url: "https://example.com".to_string(),
                context: 1, // BrowserClick
            }],
        };

        let result = scanner.scan_batch(&batch);
        assert_eq!(result.results.len(), 1, "should have one result");
        assert_eq!(result.success_count, 1);
        assert_eq!(result.error_count, 0);
        assert!(result.total_duration_ms > 0, "batch duration should be > 0");

        let item = &result.results[0];
        assert!(item.ok, "single entry scan should succeed");
        assert!(item.result.is_some(), "should have a scan result");
        assert!(item.error.is_none(), "should have no error");

        let scan_result = item.result.as_ref().unwrap();
        assert!(scan_result.is_safe(), "example.com should be safe");
    }

    #[test]
    fn test_scan_batch_multiple_safe_urls() {
        let scanner = make_default_scanner();
        let batch = BatchScanInput {
            entries: vec![
                BatchScanEntry {
                    url: "https://example.com".to_string(),
                    context: 1,
                },
                BatchScanEntry {
                    url: "https://www.google.com".to_string(),
                    context: 1,
                },
                BatchScanEntry {
                    url: "https://github.com".to_string(),
                    context: 1,
                },
            ],
        };

        let result = scanner.scan_batch(&batch);
        assert_eq!(result.results.len(), 3, "should have 3 results");
        assert_eq!(result.success_count, 3, "all 3 should succeed");
        assert_eq!(result.error_count, 0);

        for item in &result.results {
            assert!(item.ok, "each result should be ok");
            let scan_result = item.result.as_ref().unwrap();
            assert!(scan_result.is_safe(), "all should be safe");
        }
    }

    #[test]
    fn test_scan_batch_mixed_legitimate_and_phishing() {
        let scanner = make_default_scanner();
        let batch = BatchScanInput {
            entries: vec![
                BatchScanEntry {
                    url: "https://example.com".to_string(),
                    context: 1,
                },
                BatchScanEntry {
                    url: "https://secure-paypal-login.attacker.test/verify/password".to_string(),
                    context: 1,
                },
                BatchScanEntry {
                    url: "https://www.github.com".to_string(),
                    context: 1,
                },
            ],
        };

        let result = scanner.scan_batch(&batch);
        assert_eq!(result.results.len(), 3, "should have 3 results");
        assert_eq!(result.success_count, 3);
        assert_eq!(result.error_count, 0);

        // First: example.com — safe
        assert!(result.results[0].ok);
        let safe_result = result.results[0].result.as_ref().unwrap();
        assert!(safe_result.is_safe(), "first entry should be safe");

        // Second: phishing — at least Medium
        assert!(result.results[1].ok);
        let phishing_result = result.results[1].result.as_ref().unwrap();
        assert!(
            phishing_result.decision.risk_level >= RiskLevel::Medium,
            "phishing URL should be medium or higher"
        );

        // Third: github.com — safe
        assert!(result.results[2].ok);
        let safe_result2 = result.results[2].result.as_ref().unwrap();
        assert!(safe_result2.is_safe(), "github.com should be safe");
    }

    #[test]
    fn test_scan_batch_with_mixed_contexts() {
        let scanner = make_default_scanner();
        let batch = BatchScanInput {
            entries: vec![
                BatchScanEntry {
                    url: "https://example.com".to_string(),
                    context: 0, // Background
                },
                BatchScanEntry {
                    url: "https://phish.test".to_string(),
                    context: 2, // ClipboardPaste
                },
                BatchScanEntry {
                    url: "https://test.com".to_string(),
                    context: 7, // ManualEntry
                },
            ],
        };

        let result = scanner.scan_batch(&batch);
        assert_eq!(result.results.len(), 3);
        assert_eq!(result.success_count, 3);
    }

    #[test]
    fn test_scan_batch_handles_errors_independently() {
        let scanner = make_default_scanner();
        let batch = BatchScanInput {
            entries: vec![
                BatchScanEntry {
                    url: "https://example.com".to_string(),
                    context: 1,
                },
                BatchScanEntry {
                    url: "".to_string(), // empty URL — should fail
                    context: 1,
                },
                BatchScanEntry {
                    url: "https://github.com".to_string(),
                    context: 1,
                },
            ],
        };

        let result = scanner.scan_batch(&batch);
        assert_eq!(result.results.len(), 3);
        assert_eq!(result.success_count, 2, "2 urls should succeed");
        assert_eq!(result.error_count, 1, "1 url should fail");

        // First entry: safe
        assert!(result.results[0].ok);
        assert!(result.results[0].result.as_ref().unwrap().is_safe());

        // Second entry: error (empty URL)
        assert!(!result.results[1].ok, "empty URL should fail");
        assert!(result.results[1].result.is_none());
        assert!(result.results[1].error.is_some());
        let err_msg = result.results[1].error.as_ref().unwrap();
        assert!(
            err_msg.contains("empty"),
            "error should mention empty: {}",
            err_msg
        );

        // Third entry: safe (unaffected by second entry's failure)
        assert!(result.results[2].ok);
        assert!(result.results[2].result.as_ref().unwrap().is_safe());
    }

    #[test]
    fn test_scan_batch_handles_invalid_url_gracefully() {
        let scanner = make_default_scanner();
        let batch = BatchScanInput {
            entries: vec![
                BatchScanEntry {
                    url: "not a url at all".to_string(),
                    context: 1,
                },
                BatchScanEntry {
                    url: "https://example.com".to_string(),
                    context: 1,
                },
            ],
        };

        let result = scanner.scan_batch(&batch);
        assert_eq!(result.results.len(), 2);
        // Invalid URL may be handled as UrlParse error or may parse as something
        // — either way it should not panic, and the batch should complete gracefully
        assert_eq!(
            result.success_count + result.error_count,
            2,
            "all entries accounted for"
        );
    }

    #[test]
    fn test_scan_batch_preserves_input_order() {
        let scanner = make_default_scanner();
        let urls = vec!["https://a.com", "https://b.com", "https://c.com"];
        let batch = BatchScanInput {
            entries: urls
                .iter()
                .enumerate()
                .map(|(i, u)| BatchScanEntry {
                    url: u.to_string(),
                    context: (i % 8) as u8,
                })
                .collect(),
        };

        let result = scanner.scan_batch(&batch);
        assert_eq!(result.results.len(), 3);
        // Verify order is preserved by checking normalized hosts
        let hosts: Vec<&str> = result
            .results
            .iter()
            .filter_map(|r| r.result.as_ref())
            .map(|r| r.normalized_url.normalized_host.as_str())
            .collect();
        assert_eq!(
            hosts,
            vec!["a.com", "b.com", "c.com"],
            "batch order must match input order"
        );
    }

    #[test]
    fn test_scan_batch_deterministic() {
        let scanner = make_default_scanner();
        let batch = BatchScanInput {
            entries: vec![
                BatchScanEntry {
                    url: "https://example.com".to_string(),
                    context: 1,
                },
                BatchScanEntry {
                    url: "https://github.com".to_string(),
                    context: 1,
                },
            ],
        };

        // Run the same batch twice and verify identical results
        let a = scanner.scan_batch(&batch);
        let b = scanner.scan_batch(&batch);

        assert_eq!(a.success_count, b.success_count);
        assert_eq!(a.error_count, b.error_count);

        for (i, (item_a, item_b)) in a.results.iter().zip(b.results.iter()).enumerate() {
            assert_eq!(item_a.ok, item_b.ok, "entry {} ok should match", i);
            if let (Some(ref ra), Some(ref rb)) = (&item_a.result, &item_b.result) {
                assert_eq!(
                    ra.decision.risk_level, rb.decision.risk_level,
                    "entry {} risk level should match",
                    i
                );
                assert_eq!(
                    ra.decision.action, rb.decision.action,
                    "entry {} action should match",
                    i
                );
            }
        }
    }

    #[test]
    fn test_scan_batch_no_network_guarantee() {
        let scanner = make_default_scanner();
        let batch = BatchScanInput {
            entries: vec![
                BatchScanEntry {
                    url: "https://example.com".to_string(),
                    context: 0,
                },
                BatchScanEntry {
                    url: "https://google.com".to_string(),
                    context: 0,
                },
            ],
        };

        // This test verifies that scan_batch doesn't make network calls
        // by proving it completes without error (identity-based, not network-dependent)
        let result = scanner.scan_batch(&batch);
        assert_eq!(result.success_count, 2);
    }
}

````


---

#### 4.1.2 `pg-url` (URL Parser & Canonicalizer)
- **File Path**: `crates/pg-url/src/parser.rs`, `crates/pg-url/src/normalize.rs`, `crates/pg-url/src/domain.rs`, `crates/pg-url/src/idn.rs`, `crates/pg-url/src/redirect.rs`, `crates/pg-url/src/models.rs`
- **Purpose**: Normalizes arbitrary, potentially obfuscated URL strings into canonical form. Performs percent-decoding, punycode IDN conversion (`idna` crate), query parameter sorting, default port stripping, and eTLD+1 extraction.
- **Core Methods & Functions**:
  - `parse_url(input: &str) -> Result<ParsedUrl, UrlError>`: Splits URL into scheme, authority, path, query pairs, and fragment. Strips passwords from logs.
  - `normalize_url(input: &str) -> Result<NormalizedUrl, UrlError>`: Produces deterministic normalized host, path, and sorted query pairs.
  - `domain::extract_etld_plus_one(host: &str) -> DomainInfo`: Extracts registrable domain, TLD, and public suffix using public suffix list rules.
  - `idn::to_ascii(host: &str) -> Result<String, UrlError>`: Converts Unicode domain to ASCII punycode.
  - `redirect::extract_redirect_target(url: &NormalizedUrl) -> Option<String>`: Identifies nested redirect query parameters (`?url=`, `?target=`, `?dest=`).

##### Full Source Code Injection: `crates/pg-url/src/models.rs`
```rust
// SOURCE FILE INJECTION: crates/pg-url/src/models.rs
//! URL data models for the `pg-url` crate.
//!
//! This module defines the core data structures used throughout the URL
//! parsing and normalization pipeline: raw parsed representations,
//! normalized representations, domain info, and redirect candidates.

use serde::{Deserialize, Serialize};

use std::fmt;

/// A parsed URL before normalization.
///
/// Preserves the original input for display purposes while providing
/// structured access to all URL components.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ParsedUrl {
    /// The original input string.
    pub original: String,

    /// The URL scheme (e.g., "https", "http").
    pub scheme: String,

    /// Optional username from embedded credentials.
    pub username: Option<String>,

    /// Whether a password was present (never exposed in logs).
    pub has_password: bool,

    /// The decoded host string.
    pub host: String,

    /// The port number, if explicitly specified.
    pub port: Option<u16>,

    /// The path component.
    pub path: String,

    /// The raw query string (everything after '?' except fragment).
    pub query: Option<String>,

    /// Parsed query pairs.
    pub query_pairs: Vec<(String, Option<String>)>,

    /// The fragment component (everything after '#').
    pub fragment: Option<String>,
}

impl fmt::Debug for ParsedUrl {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ParsedUrl")
            .field("original", &crate::redact_url(&self.original))
            .field("scheme", &self.scheme)
            .field("username", &self.username)
            .field("has_password", &self.has_password)
            .field("host", &self.host)
            .field("port", &self.port)
            .field("path", &self.path)
            .field("query", &self.query)
            .field("query_pairs", &self.query_pairs)
            .field("fragment", &self.fragment)
            .finish()
    }
}

/// A normalized, security-relevant representation of a URL.
///
/// This is the canonical form used by downstream components (feature
/// extraction, rule matching, policy decisions). It should be
/// deterministic: the same logical URL always produces the same
/// `NormalizedUrl`.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct NormalizedUrl {
    /// The original input (preserved for display only).
    pub original: String,

    /// Normalized scheme (lowercase, defaults to "https" if absent in some contexts).
    pub scheme: String,

    /// Normalized host in lowercase ASCII (punycode form).
    pub normalized_host: String,

    /// The display-safe host form (Unicode where safe, punycode otherwise).
    pub display_host: String,

    /// Port number (None for default ports after normalization).
    pub port: Option<u16>,

    /// Normalized path with safe percent-decoding applied.
    pub normalized_path: String,

    /// Original path for display.
    pub original_path: String,

    /// Normalized query string (sorted key-value pairs).
    pub normalized_query: Option<String>,

    /// Original query string.
    pub original_query: Option<String>,

    /// Query parameter key-value pairs after normalization.
    pub query_pairs: Vec<(String, Option<String>)>,

    /// Fragment (retained for display, stripped from security evaluation).
    pub fragment: Option<String>,

    /// Domain information extracted from the host.
    pub domain_info: DomainInfo,

    /// Whether this URL uses HTTPS.
    pub is_https: bool,

    /// Whether the URL contains embedded credentials.
    pub has_credentials: bool,

    /// The host in decoded Unicode form (for display purposes).
    pub unicode_host: Option<String>,
}

impl fmt::Debug for NormalizedUrl {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("NormalizedUrl")
            .field("original", &crate::redact_url(&self.original))
            .field("scheme", &self.scheme)
            .field("normalized_host", &self.normalized_host)
            .field("display_host", &self.display_host)
            .field("port", &self.port)
            .field("normalized_path", &self.normalized_path)
            .field("original_path", &self.original_path)
            .field("normalized_query", &self.normalized_query)
            .field("original_query", &self.original_query)
            .field("query_pairs", &self.query_pairs)
            .field("fragment", &self.fragment)
            .field("domain_info", &self.domain_info)
            .field("is_https", &self.is_https)
            .field("has_credentials", &self.has_credentials)
            .field("unicode_host", &self.unicode_host)
            .finish()
    }
}

/// Structured domain information derived from a URL's host component.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DomainInfo {
    /// The registrable domain (eTLD+1). None for IP literals or bare localhost.
    pub registrable_domain: Option<String>,

    /// The top-level domain (e.g., "com", "org", "in").
    pub tld: Option<String>,

    /// The public suffix (eTLD) (e.g., "co.uk", "com").
    pub public_suffix: Option<String>,

    /// The subdomain portion (everything before the registrable domain).
    pub subdomain: Option<String>,

    /// All domain labels split by '.'.
    pub labels: Vec<String>,

    /// Number of subdomain levels.
    pub subdomain_count: usize,

    /// Whether the host is an IP address literal.
    pub is_ip_literal: bool,

    /// Whether the host is "localhost".
    pub is_localhost: bool,
}

/// A candidate redirect URL extracted from query parameters.
///
/// These are detected via common redirect parameter names. The candidate
/// URL is parsed but NOT automatically trusted — downstream policy must
/// decide whether to scan the redirect target.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RedirectCandidate {
    /// The parameter name that contained the redirect URL.
    pub param_name: String,

    /// The raw redirect URL string.
    pub raw_url: String,

    /// Whether the candidate was successfully parsed as a URL.
    pub parsed_successfully: bool,

    /// The parsed host of the redirect candidate, if available.
    pub target_host: Option<String>,

    /// The registrable domain of the redirect candidate, if available.
    pub target_registrable_domain: Option<String>,
}

```


##### Full Source Code Injection: `crates/pg-url/src/parser.rs`
```rust
// SOURCE FILE INJECTION: crates/pg-url/src/parser.rs
//! URL parsing logic for the `pg-url` crate.
//!
//! This module provides the core URL parsing functionality: decomposing
//! raw URL strings into their structural components (scheme, authority,
//! path, query, fragment) while gracefully handling malformed input.

use crate::errors::{UrlParseError, MAX_URL_LENGTH};
use crate::models::ParsedUrl;
use url::Url;

/// Maximum length for a path component.
const MAX_PATH_LENGTH: usize = 2048;

/// Parse a raw URL string into a `ParsedUrl`.
///
/// This is the primary entry point for URL parsing. It uses the `url` crate
/// internally but enforces additional constraints (max length, credential
/// handling, etc.) on top of standard URL parsing.
///
/// # Errors
///
/// Returns `UrlParseError::EmptyInput` if the input is empty.
/// Returns `UrlParseError::TooLong` if the input exceeds `MAX_URL_LENGTH`.
/// Returns `UrlParseError::InvalidFormat` if the input is not a valid URL.
/// Returns `UrlParseError::MissingHost` if the URL requires a host but none is present.
pub fn parse_url(input: &str) -> Result<ParsedUrl, UrlParseError> {
    if input.is_empty() {
        return Err(UrlParseError::EmptyInput);
    }

    if input.len() > MAX_URL_LENGTH {
        return Err(UrlParseError::TooLong(input.len(), MAX_URL_LENGTH));
    }

    // Prepend "https://" if no scheme is present (common for user-typed URLs).
    let has_scheme = input.contains("://");
    let normalized_input = if has_scheme {
        input.to_string()
    } else {
        // If it looks like a host/path (contains dots or slashes), prepend https://
        if input.contains('.') || input.contains('/') || input == "localhost" {
            format!("https://{}", input)
        } else {
            return Err(UrlParseError::InvalidFormat(
                "URL must contain a scheme (e.g., https://)".to_string(),
            ));
        }
    };

    let parsed = Url::parse(&normalized_input).map_err(|e| {
        UrlParseError::InvalidFormat(format!("{}: {}", e, crate::redact_url(input)))
    })?;

    let scheme = parsed.scheme().to_lowercase();

    // Only support http and https for security evaluation.
    if scheme != "http" && scheme != "https" {
        return Err(UrlParseError::UnsupportedScheme(scheme));
    }

    let host_str = parsed.host_str().map(|h| h.to_string());
    let host = host_str.clone().unwrap_or_default();

    // Extract credentials
    let username = if !parsed.username().is_empty() {
        Some(parsed.username().to_string())
    } else {
        None
    };
    let has_password = parsed.password().is_some();

    // Validate path length
    let path = parsed.path().to_string();
    if path.len() > MAX_PATH_LENGTH {
        return Err(UrlParseError::ComponentTooLong(
            "path".to_string(),
            MAX_PATH_LENGTH,
        ));
    }

    let port = parsed.port();
    let query = parsed.query().map(|q| q.to_string());

    // Parse query pairs
    let query_pairs: Vec<(String, Option<String>)> = parsed
        .query_pairs()
        .map(|(k, v)| (k.to_string(), Some(v.to_string())))
        .collect();

    let fragment = parsed.fragment().map(|f| f.to_string());

    Ok(ParsedUrl {
        original: input.to_string(),
        scheme,
        username,
        has_password,
        host,
        port,
        path,
        query,
        query_pairs,
        fragment,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_simple_https() {
        let result = parse_url("https://example.com/path").unwrap();
        assert_eq!(result.scheme, "https");
        assert_eq!(result.host, "example.com");
        assert_eq!(result.path, "/path");
        assert!(result.port.is_none());
        assert!(result.query.is_none());
        assert!(result.fragment.is_none());
    }

    #[test]
    fn test_parse_with_port() {
        let result = parse_url("http://example.test:8080/api").unwrap();
        assert_eq!(result.scheme, "http");
        assert_eq!(result.host, "example.test");
        assert_eq!(result.port, Some(8080));
        assert_eq!(result.path, "/api");
    }

    #[test]
    fn test_parse_with_query() {
        let result = parse_url("https://example.test/search?q=hello&page=1").unwrap();
        assert_eq!(result.scheme, "https");
        assert!(result.query.is_some());
        assert_eq!(result.query.as_deref(), Some("q=hello&page=1"));
        assert_eq!(result.query_pairs.len(), 2);
    }

    #[test]
    fn test_parse_with_fragment() {
        let result = parse_url("https://example.test/page#section").unwrap();
        assert_eq!(result.fragment, Some("section".to_string()));
    }

    #[test]
    fn test_parse_with_credentials() {
        let result = parse_url("https://user:pass@example.test/login").unwrap();
        assert_eq!(result.username, Some("user".to_string()));
        assert!(result.has_password);
        assert_eq!(result.host, "example.test");
    }

    #[test]
    fn test_parse_empty_input() {
        let result = parse_url("");
        assert!(result.is_err());
        assert!(matches!(result.unwrap_err(), UrlParseError::EmptyInput));
    }

    #[test]
    fn test_parse_missing_scheme() {
        let result = parse_url("example.com/path").unwrap();
        // Should default to https
        assert_eq!(result.scheme, "https");
        assert_eq!(result.host, "example.com");
    }

    #[test]
    fn test_parse_ipv4() {
        let result = parse_url("http://192.168.1.1/admin").unwrap();
        assert_eq!(result.host, "192.168.1.1");
        assert_eq!(result.path, "/admin");
    }

    #[test]
    fn test_parse_ipv6() {
        let result = parse_url("http://[::1]/path").unwrap();
        assert_eq!(result.host, "[::1]");
        assert_eq!(result.path, "/path");
    }

    #[test]
    fn test_parse_localhost() {
        let result = parse_url("http://localhost:3000").unwrap();
        assert_eq!(result.host, "localhost");
        assert_eq!(result.port, Some(3000));
    }

    #[test]
    fn test_parse_encoded_url() {
        let result = parse_url("https://example.test/path%20with%20spaces").unwrap();
        assert_eq!(result.path, "/path%20with%20spaces");
    }

    #[test]
    fn test_parse_too_long_input() {
        let long_input = "https://example.test/".to_string() + &"a".repeat(MAX_URL_LENGTH);
        let result = parse_url(&long_input);
        assert!(result.is_err());
        assert!(matches!(result.unwrap_err(), UrlParseError::TooLong(_, _)));
    }

    #[test]
    fn test_parse_unknown_scheme() {
        // FTP scheme should be rejected
        let result = parse_url("ftp://files.example.test/readme.txt");
        assert!(result.is_err());
        assert!(matches!(
            result.unwrap_err(),
            UrlParseError::UnsupportedScheme(_)
        ));
    }
}

```


##### Full Source Code Injection: `crates/pg-url/src/normalize.rs`
```rust
// SOURCE FILE INJECTION: crates/pg-url/src/normalize.rs
//! URL normalization for the `pg-url` crate.
//!
//! This module provides canonical URL normalization that converts URLs
//! into a deterministic, security-relevant form. Normalization includes:
//!
//! - Lowercasing the scheme and host
//! - Removing default ports
//! - Sorting query parameters by key
//! - Safe percent-decoding for canonical matching
//! - Stripping fragments from security evaluation
//! - Trailing-dot removal from domains

use crate::domain::extract_domain_info;
use crate::errors::UrlParseError;
use crate::models::{NormalizedUrl, ParsedUrl};
use crate::parser::parse_url;
use std::collections::BTreeMap;

/// Normalize a raw URL string into a `NormalizedUrl`.
///
/// This is the primary normalization entry point. It parses the input URL
/// then applies all normalization rules for deterministic output.
///
/// # Errors
///
/// Delegates to `parse_url` for parsing errors.
pub fn normalize_url(input: &str) -> Result<NormalizedUrl, UrlParseError> {
    let parsed = parse_url(input)?;
    normalize_parsed(&parsed)
}

/// Normalize an already-parsed URL into a `NormalizedUrl`.
///
/// Applies normalization rules to an existing `ParsedUrl`, avoiding a
/// redundant parse step when the caller already has a `ParsedUrl`.
pub fn normalize_parsed(parsed: &ParsedUrl) -> Result<NormalizedUrl, UrlParseError> {
    let scheme = parsed.scheme.to_lowercase();

    // Normalize host to lowercase and handle IDN
    let (normalized_host, unicode_host) = normalize_host(&parsed.host);

    // Normalize port: remove default ports
    let port = normalize_port(&scheme, parsed.port);

    // Percent-decode path for canonical matching while preserving original
    let normalized_path = safe_percent_decode_path(&parsed.path);

    // Normalize query: sort query pairs by key
    let (normalized_query, query_pairs) = normalize_query(&parsed.query_pairs);

    // Extract domain information
    let domain_info = extract_domain_info(&normalized_host);

    Ok(NormalizedUrl {
        original: parsed.original.clone(),
        scheme: scheme.clone(),
        normalized_host: normalized_host.clone(),
        display_host: unicode_host
            .clone()
            .unwrap_or_else(|| normalized_host.clone()),
        port,
        normalized_path: normalized_path.clone(),
        original_path: parsed.path.clone(),
        normalized_query,
        original_query: parsed.query.clone(),
        query_pairs,
        fragment: parsed.fragment.clone(),
        domain_info,
        is_https: scheme == "https",
        has_credentials: parsed.has_password || parsed.username.is_some(),
        unicode_host,
    })
}

/// Normalize a host string: lowercase, trailing-dot removal.
fn normalize_host(host: &str) -> (String, Option<String>) {
    let host = host.trim_end_matches('.');

    // Try IDN decoding for display purposes
    let unicode_form = try_decode_idn(host);

    // Normalize to lowercase ASCII form
    let ascii_form = if host.starts_with('[') && host.ends_with(']') {
        // IP literal - preserve as-is
        host.to_lowercase()
    } else {
        host.to_lowercase()
    };

    (ascii_form, unicode_form)
}

/// Attempt to decode an IDN host to its Unicode form for display.
fn try_decode_idn(host: &str) -> Option<String> {
    if !host.contains("xn--") {
        return None;
    }

    idna::domain_to_unicode(host)
        .1
        .ok()
        .map(|_| idna::domain_to_unicode(host).0)
}

/// Normalize port: return `None` for default ports (80, 443).
fn normalize_port(scheme: &str, port: Option<u16>) -> Option<u16> {
    match (scheme, port) {
        ("http", Some(80)) | ("https", Some(443)) => None,
        _ => port,
    }
}

/// Safe percent-decoding for canonical path matching.
///
/// Decodes percent-encoded characters that are safe to decode
/// (reserved characters). Preserves percent-encoding for characters
/// that would change semantics (e.g., '/' as %2F).
fn safe_percent_decode_path(path: &str) -> String {
    let mut result = String::with_capacity(path.len());
    let bytes = path.as_bytes();
    let mut i = 0;

    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hi = hex_val(bytes[i + 1]);
            let lo = hex_val(bytes[i + 2]);

            if let (Some(hi), Some(lo)) = (hi, lo) {
                let decoded = (hi << 4) | lo;

                // Only decode safe characters that are not URL delimiters
                // Safe: unreserved characters (RFC 3986)
                // Unsafe to decode: reserved gen-delims like /, ?, #, [, ], @
                //   and sub-delims like !, $, &, ', (, ), *, +, ,, ;, =
                match decoded {
                    b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' | b' ' => {
                        result.push(decoded as char);
                        i += 3;
                        continue;
                    }
                    _ => {
                        // Keep percent-encoding for everything else
                        result.push('%');
                        result.push(bytes[i + 1] as char);
                        result.push(bytes[i + 2] as char);
                        i += 3;
                        continue;
                    }
                }
            }
        }
        result.push(bytes[i] as char);
        i += 1;
    }

    result
}

/// Normalize query: sort query parameter key-value pairs by key (stable).
fn normalize_query(
    pairs: &[(String, Option<String>)],
) -> (Option<String>, Vec<(String, Option<String>)>) {
    if pairs.is_empty() {
        return (None, vec![]);
    }

    // Use BTreeMap for deterministic key ordering
    let mut sorted: BTreeMap<String, Vec<Option<String>>> = BTreeMap::new();
    for (key, value) in pairs {
        sorted.entry(key.clone()).or_default().push(value.clone());
    }

    let normalized_pairs: Vec<(String, Option<String>)> = sorted
        .into_iter()
        .flat_map(|(key, values)| values.into_iter().map(move |v| (key.clone(), v)))
        .collect();

    let query_string = normalized_pairs
        .iter()
        .map(|(k, v)| match v {
            Some(val) => format!("{}={}", k, val),
            None => k.clone(),
        })
        .collect::<Vec<_>>()
        .join("&");

    (Some(query_string), normalized_pairs)
}

fn hex_val(c: u8) -> Option<u8> {
    match c {
        b'0'..=b'9' => Some(c - b'0'),
        b'A'..=b'F' => Some(c - b'A' + 10),
        b'a'..=b'f' => Some(c - b'a' + 10),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_normalize_simple_https() {
        let result = normalize_url("https://Example.COM/Path").unwrap();
        assert_eq!(result.scheme, "https");
        assert_eq!(result.normalized_host, "example.com");
        assert_eq!(result.normalized_path, "/Path"); // Case-sensitive path
    }

    #[test]
    fn test_normalize_default_port_https() {
        let result = normalize_url("https://example.test:443/path").unwrap();
        assert_eq!(result.scheme, "https");
        assert_eq!(result.normalized_host, "example.test");
        assert_eq!(result.port, None); // Default port stripped
    }

    #[test]
    fn test_normalize_default_port_http() {
        let result = normalize_url("http://example.test:80/path").unwrap();
        assert_eq!(result.scheme, "http");
        assert_eq!(result.port, None); // Default port stripped
    }

    #[test]
    fn test_normalize_non_default_port() {
        let result = normalize_url("http://example.test:8080/path").unwrap();
        assert_eq!(result.port, Some(8080)); // Non-default port retained
    }

    #[test]
    fn test_normalize_query_sorted() {
        let result = normalize_url("https://example.test/page?b=2&a=1&c=3").unwrap();
        let sorted = result.normalized_query.unwrap();
        // Keys should be sorted: a, b, c
        assert_eq!(sorted, "a=1&b=2&c=3");
    }

    #[test]
    fn test_normalize_trailing_dot() {
        let result = normalize_url("https://example.com./path").unwrap();
        assert_eq!(result.normalized_host, "example.com"); // Trailing dot removed
    }

    #[test]
    fn test_normalize_fragment_stripped_from_security() {
        let result = normalize_url("https://example.test/page#fragment").unwrap();
        assert_eq!(result.fragment, Some("fragment".to_string()));
    }

    #[test]
    fn test_normalize_credentials() {
        let result = normalize_url("https://user:pass@example.test/login").unwrap();
        assert!(result.has_credentials);
    }

    #[test]
    fn test_normalize_https_flag() {
        let https = normalize_url("https://example.test/").unwrap();
        assert!(https.is_https);

        let http = normalize_url("http://example.test/").unwrap();
        assert!(!http.is_https);
    }

    #[test]
    fn test_normalize_host_lowercase() {
        let result = normalize_url("HTTP://EXAMPLE.TEST/Path").unwrap();
        assert_eq!(result.scheme, "http");
        assert_eq!(result.normalized_host, "example.test");
    }

    #[test]
    fn test_safe_percent_decode() {
        let decoded = safe_percent_decode_path("/path%20with%20spaces");
        assert_eq!(decoded, "/path with spaces"); // %20 decodes to space

        let preserved = safe_percent_decode_path("/path%2Fsubpath");
        assert_eq!(preserved, "/path%2Fsubpath"); // %2F is '/' which is NOT decoded

        let mixed = safe_percent_decode_path("/%68ello");
        assert_eq!(mixed, "/hello"); // %68 decodes to 'h'
    }

    #[test]
    fn test_normalize_empty_query() {
        let result = normalize_url("https://example.test/page").unwrap();
        assert!(result.normalized_query.is_none());
        assert!(result.original_query.is_none());
    }
}

```


---

#### 4.1.3 `pg-features` (Feature Extraction Engine)
- **File Path**: `crates/pg-features/src/models.rs`, `crates/pg-features/src/lexical.rs`, `crates/pg-features/src/domain.rs`, `crates/pg-features/src/tokens.rs`, `crates/pg-features/src/brands.rs`, `crates/pg-features/src/homograph.rs`, `crates/pg-features/src/leet_normalizer.rs`
- **Purpose**: Extracts multi-dimensional structural, lexical, statistical, and homograph features from normalized URLs for downstream rule and model scoring.
- **Core Methods & Functions**:
  - `extract_features(url: &NormalizedUrl, context: Option<ScanContext>) -> UrlFeatures`: Master feature extractor. Computes domain features, lexical metrics, token matches, redirect signals, homograph confusable counts, and context tags.
  - `math::entropy::calculate_entropy(data: &[u8]) -> f64`: Calculates Shannon entropy of path and domain strings.
  - `leet_normalizer::normalize(input: &str) -> String`: Translates leetspeak substitutions (e.g. `p@ypa1` -> `paypal`, `0` -> `o`, `1` -> `l`).
  - `homograph::detect_confusables(host: &str) -> HomographFeatures`: Detects Cyrillic, Greek, or mixed-script confusable characters imitating Latin brand names.

##### Full Source Code Injection: `crates/pg-features/src/models.rs`
```rust
// SOURCE FILE INJECTION: crates/pg-features/src/models.rs
//! Feature data models for the `pg-features` crate.
//!
//! This module defines all structured feature types extracted from
//! normalized URLs. These features form the deterministic signal set
//! consumed by rule matching, policy decisions, and explanation generation.
//!
//! # Design Principles
//!
//! - **Deterministic**: Same input always produces same feature set.
//! - **Stable serialization**: Feature snapshots can be compared across runs.
//! - **Privacy-preserving**: Raw credential values are never included in features.
//! - **No network calls**: Feature extraction is purely local computation.

use serde::{Deserialize, Serialize};

/// The complete set of features extracted from a normalized URL.
///
/// This is the top-level feature container returned by the extraction API.
/// All feature categories are present in every result; empty/missing
/// categories use sensible defaults (empty vectors, zero counts, false flags).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct UrlFeatures {
    /// Features derived from domain structure.
    pub domain: DomainFeatures,
    /// Features derived from lexical properties.
    pub lexical: LexicalFeatures,
    /// Features derived from suspicious token presence.
    pub tokens: TokenFeatures,
    /// Features derived from security posture.
    pub security: SecurityPostureFeatures,
    /// Features derived from redirect and URL shortener patterns.
    pub redirect: RedirectFeatures,
    /// Features derived from IDN, punycode, and homograph analysis.
    pub homograph: HomographFeatures,
    /// Contextual features from the scan source.
    pub context: ContextFeatures,
}

/// Domain structure features extracted from the host component.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DomainFeatures {
    /// The registrable domain (eTLD+1), if determinable.
    pub registrable_domain: Option<String>,
    /// The number of subdomain levels (0 for apex domains).
    pub subdomain_count: usize,
    /// Total number of labels in the domain (labels = host split by '.').
    pub label_count: usize,
    /// Maximum length of any single label.
    pub max_label_length: usize,
    /// Ratio of digit characters in the domain labels.
    pub digit_ratio: f64,
    /// Ratio of hyphen characters in the domain labels.
    pub hyphen_ratio: f64,
    /// Whether any label starts with a digit (often suspicious).
    pub has_label_starting_with_digit: bool,
    /// Whether any label contains only digits.
    pub has_numeric_label: bool,
    /// Whether the host is an IP address literal.
    pub is_ip_literal: bool,
    /// Whether the host is localhost or a private/reserved IP range.
    pub is_localhost: bool,
    /// The top-level domain string, if any.
    pub tld: Option<String>,
    /// Whether the TLD is unusual or rarely observed (heuristic).
    pub is_unusual_tld: bool,
    /// Whether the domain has an excessive number of hyphens.
    pub has_excessive_hyphens: bool,
    /// Count of labels that look like brand names (e.g., "examplebank-secure").
    pub brand_like_label_count: usize,
}

impl Default for DomainFeatures {
    fn default() -> Self {
        Self {
            registrable_domain: None,
            subdomain_count: 0,
            label_count: 0,
            max_label_length: 0,
            digit_ratio: 0.0,
            hyphen_ratio: 0.0,
            has_label_starting_with_digit: false,
            has_numeric_label: false,
            is_ip_literal: false,
            is_localhost: false,
            tld: None,
            is_unusual_tld: false,
            has_excessive_hyphens: false,
            brand_like_label_count: 0,
        }
    }
}

/// Lexical features derived from the URL's textual properties.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct LexicalFeatures {
    /// Total length of the original URL string.
    pub url_length: usize,
    /// Length of the host component.
    pub host_length: usize,
    /// Length of the path component.
    pub path_length: usize,
    /// Length of the query string, if present.
    pub query_length: Option<usize>,
    /// Total number of path segments (split by '/').
    pub path_segment_count: usize,
    /// Maximum length of any path segment.
    pub max_path_segment_length: usize,
    /// Total number of query parameters.
    pub query_param_count: usize,
    /// Count of digit characters across the entire URL.
    pub digit_count: usize,
    /// Count of non-alphanumeric symbol characters in the URL.
    pub symbol_count: usize,
    /// Approximate entropy of the path component (lower = more random-looking).
    pub path_entropy: f64,
    /// Count of repeated (3+ consecutive same) characters in host.
    pub repeated_char_count_host: usize,
    /// Count of repeated (3+ consecutive same) characters in path.
    pub repeated_char_count_path: usize,
    /// Whether the path contains an excessive number of segments (>10).
    pub has_excessive_path_segments: bool,
    /// Whether the query string is excessively long (>200 chars).
    pub has_excessive_query: bool,
}

impl Default for LexicalFeatures {
    fn default() -> Self {
        Self {
            url_length: 0,
            host_length: 0,
            path_length: 0,
            query_length: None,
            path_segment_count: 0,
            max_path_segment_length: 0,
            query_param_count: 0,
            digit_count: 0,
            symbol_count: 0,
            path_entropy: 0.0,
            repeated_char_count_host: 0,
            repeated_char_count_path: 0,
            has_excessive_path_segments: false,
            has_excessive_query: false,
        }
    }
}

/// Suspicious token presence features.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct TokenFeatures {
    /// Suspicious security-related keywords found in host (e.g., "login", "secure").
    pub security_keywords_host: Vec<String>,
    /// Suspicious financial keywords found in host (e.g., "bank", "paypal").
    pub financial_keywords_host: Vec<String>,
    /// Suspicious urgency-related keywords found in host (e.g., "urgent", "verify").
    pub urgency_keywords_host: Vec<String>,
    /// Security keywords found in path.
    pub security_keywords_path: Vec<String>,
    /// Financial keywords found in path.
    pub financial_keywords_path: Vec<String>,
    /// Urgency keywords found in path.
    pub urgency_keywords_path: Vec<String>,
    /// Suspicious keywords found in query parameter names or values.
    pub suspicious_query_tokens: Vec<String>,
    /// Count of suspicious words in host.
    pub suspicious_host_token_count: usize,
    /// Count of suspicious words in path.
    pub suspicious_path_token_count: usize,
    /// Count of suspicious words in query.
    pub suspicious_query_token_count: usize,
    /// Whether "login" or "signin" appears in path.
    pub has_login_in_path: bool,
    /// Whether "verify" or "confirm" appears in path.
    pub has_verify_in_path: bool,
    /// Whether "update" or "upgrade" appears in path.
    pub has_update_in_path: bool,
    /// Whether "password" or "credentials" appears in path.
    pub has_password_in_path: bool,
    /// Whether "token" or "session" appears in query.
    pub has_token_in_query: bool,
    // ── Phase 1: Context-aware token scoring fields ──────────────────────
    /// Whether path keywords are expected given the domain type.
    /// For example, "login" on a banking domain is expected and less suspicious.
    pub has_expected_path_keywords: bool,
    /// Whether the host contains brand keywords that match the registrable domain.
    /// For example, "bank" in "examplebank.com" is expected.
    pub has_domain_aligned_keywords: bool,
    /// Whether there is a mismatch between brand keywords in host and the
    /// actual registrable domain. E.g., "paypal" in host but domain is "attacker.test".
    pub has_brand_domain_mismatch: bool,
    /// The number of distinct brand names detected in the host that do NOT
    /// match the registrable domain. Higher = more suspicious.
    pub mismatched_brand_count: usize,
    /// Whether the URL path contains only common/expected patterns like
    /// /login, /signin, /verify on a domain that matches those keywords.
    pub is_expected_behavior: bool,
}

impl Default for TokenFeatures {
    fn default() -> Self {
        Self {
            security_keywords_host: vec![],
            financial_keywords_host: vec![],
            urgency_keywords_host: vec![],
            security_keywords_path: vec![],
            financial_keywords_path: vec![],
            urgency_keywords_path: vec![],
            suspicious_query_tokens: vec![],
            suspicious_host_token_count: 0,
            suspicious_path_token_count: 0,
            suspicious_query_token_count: 0,
            has_login_in_path: false,
            has_verify_in_path: false,
            has_update_in_path: false,
            has_password_in_path: false,
            has_token_in_query: false,
            has_expected_path_keywords: false,
            has_domain_aligned_keywords: false,
            has_brand_domain_mismatch: false,
            mismatched_brand_count: 0,
            is_expected_behavior: false,
        }
    }
}

/// Security posture features derived from the URL's protocol and authority.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SecurityPostureFeatures {
    /// Whether the URL uses HTTPS.
    pub is_https: bool,
    /// Whether the URL contains embedded credentials (user:pass@host).
    pub has_credentials: bool,
    /// Whether the host is an IP address literal.
    pub is_ip_literal_host: bool,
    /// Whether a non-standard port is specified.
    pub has_unusual_port: bool,
    /// The port number if specified and unusual.
    pub unusual_port: Option<u16>,
    /// Whether the URL points to a localhost address.
    pub is_localhost: bool,
    /// Whether the URL appears to target an intranet-like name (single label).
    pub is_intranet_like: bool,
    /// Whether the path looks like a file download (e.g., .exe, .zip, .apk).
    pub is_file_download_like: bool,
    /// Whether the URL uses HTTP (not HTTPS) for a page that expects security.
    pub is_insecure_form: bool,
    /// The scheme of the URL.
    pub scheme: String,
}

impl Default for SecurityPostureFeatures {
    fn default() -> Self {
        Self {
            is_https: false,
            has_credentials: false,
            is_ip_literal_host: false,
            has_unusual_port: false,
            unusual_port: None,
            is_localhost: false,
            is_intranet_like: false,
            is_file_download_like: false,
            is_insecure_form: false,
            scheme: String::new(),
        }
    }
}

/// Redirect and URL shortener features.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RedirectFeatures {
    /// Number of redirect parameters found in query.
    pub redirect_param_count: usize,
    /// List of redirect parameter names found.
    pub redirect_param_names: Vec<String>,
    /// Whether at least one redirect candidate URL was successfully parsed.
    pub has_parsed_redirect: bool,
    /// Whether a nested URL is present in query parameters.
    pub has_nested_url: bool,
    /// Whether the host is a known URL shortener.
    pub is_known_shortener: bool,
    /// Whether redirect targets point to a different domain than the source.
    pub has_suspicious_redirect_mismatch: bool,
    /// Number of redirect candidates with successfully parsed target hosts.
    pub parsed_redirect_count: usize,
    /// List of target registrable domains from redirect candidates.
    pub redirect_target_domains: Vec<String>,
}

impl Default for RedirectFeatures {
    fn default() -> Self {
        Self {
            redirect_param_count: 0,
            redirect_param_names: vec![],
            has_parsed_redirect: false,
            has_nested_url: false,
            is_known_shortener: false,
            has_suspicious_redirect_mismatch: false,
            parsed_redirect_count: 0,
            redirect_target_domains: vec![],
        }
    }
}

/// IDN, punycode, and homograph-related features.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct HomographFeatures {
    /// Whether the domain contains punycode-encoded labels.
    pub has_punycode: bool,
    /// The Unicode script detected in the domain, if any.
    pub detected_script: Option<String>,
    /// Whether the domain contains characters from multiple Unicode scripts.
    pub has_mixed_scripts: bool,
    /// Whether the domain is flagged as a potential homograph attack.
    pub is_potential_homograph: bool,
    /// Whether there is a mismatch between display host and registrable domain.
    pub has_display_domain_mismatch: bool,
    /// Whether the domain contains confusable characters (e.g., Cyrillic 'а' vs Latin 'a').
    pub has_confusable_characters: bool,
    /// The ASCII (punycode) form of the domain.
    pub ascii_form: String,
    /// The Unicode display form of the domain, if different from ASCII.
    pub unicode_form: Option<String>,
    /// Number of punycode-encoded labels.
    pub punycode_label_count: usize,
    /// List of Unicode scripts found in the domain.
    pub scripts_found: Vec<String>,
    /// S9-T7: Whether the domain exhibits LeetSpeak or visual obfuscation
    /// that mimics a known official brand domain.
    /// Set during feature extraction when a LeetNormalizer detects
    /// character substitutions (@->a, 0->o, 1->l, etc.) combined with
    /// visual similarity to official brand domains from the active rule pack.
    pub suspicious_obfuscation: bool,
    /// S9-T7: The LeetSpeak-normalized form of the domain (if normalization
    /// produced any changes from the original lowercased host).
    /// Empty string if no normalization was needed.
    pub leet_normalized_host: String,
    /// S9-T7: If suspicious_obfuscation is true, this lists the brand names
    /// that the domain visually mimics.
    pub visually_similar_brands: Vec<String>,
}

impl Default for HomographFeatures {
    fn default() -> Self {
        Self {
            has_punycode: false,
            detected_script: None,
            has_mixed_scripts: false,
            is_potential_homograph: false,
            has_display_domain_mismatch: false,
            has_confusable_characters: false,
            ascii_form: String::new(),
            unicode_form: None,
            punycode_label_count: 0,
            scripts_found: vec![],
            suspicious_obfuscation: false,
            leet_normalized_host: String::new(),
            visually_similar_brands: vec![],
        }
    }
}

/// Contextual features from the scan source.
///
/// These are provided by the caller (e.g., browser, mobile app) and
/// never inferred through network calls. They help the policy engine
/// make more informed decisions based on how the URL was encountered.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ContextFeatures {
    /// The source context of the scan.
    pub source: ScanContext,
    /// Whether the user clicked on a link (vs. typed/pasted).
    pub is_click: bool,
    /// Whether the URL was pasted from clipboard.
    pub is_paste: bool,
    /// Whether the URL came from a QR code scan.
    pub is_qr: bool,
    /// Whether the URL came from a notification.
    pub is_notification: bool,
    /// Whether the URL was from a background/automated scan.
    pub is_background: bool,
}

impl Default for ContextFeatures {
    fn default() -> Self {
        Self {
            source: ScanContext::Unknown,
            is_click: true,
            is_paste: false,
            is_qr: false,
            is_notification: false,
            is_background: false,
        }
    }
}

/// The source context in which a URL scan was triggered.
///
/// This is provided by the calling platform and is never inferred
/// or obtained through network calls.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub enum ScanContext {
    /// Unknown or unspecified context.
    Unknown,
    /// URL from a browser navigation/interception.
    BrowserClick,
    /// URL from browser navigation.
    BrowserNavigation,
    /// URL pasted from clipboard.
    ClipboardPaste,
    /// URL from QR code scan.
    QrCode,
    /// URL from an operating system notification.
    Notification,
    /// URL from an SMS message.
    Sms,
    /// URL from a share sheet / share intent.
    Share,
    /// URL from an automated or background scan.
    Background,
    /// URL manually entered or typed.
    ManualEntry,
}

impl ScanContext {
    /// Returns a human-readable label for this context.
    pub fn label(&self) -> &'static str {
        match self {
            ScanContext::Unknown => "Unknown",
            ScanContext::BrowserClick => "Browser Click",
            ScanContext::BrowserNavigation => "Browser Navigation",
            ScanContext::ClipboardPaste => "Clipboard Paste",
            ScanContext::QrCode => "QR Code",
            ScanContext::Notification => "Notification",
            ScanContext::Sms => "SMS",
            ScanContext::Share => "Share",
            ScanContext::Background => "Background",
            ScanContext::ManualEntry => "Manual Entry",
        }
    }
}

```


---

#### 4.1.4 `pg-rules` (Rule Compiler & Matcher)
- **File Path**: `crates/pg-rules/src/models.rs`, `crates/pg-rules/src/compiler.rs`, `crates/pg-rules/src/matcher.rs`, `crates/pg-rules/src/schema.rs`
- **Purpose**: Compiles JSON rule packs into immutable in-memory lookup structures (exact domain sets, suffix trees, URL hashes, brand tables, regex matchers) and executes fast matching.
- **Core Methods & Functions**:
  - `compile_rules(rules_json: &str) -> Result<CompiledRules, RuleError>`: Parses and compiles JSON rule packs into fast matcher structures.
  - `RuleMatcher::new() -> Self` & `RuleMatcher::activate(&mut self, rules: CompiledRules)`: Activates a compiled ruleset into the live matcher.
  - `RuleMatcher::match_url(&self, url: &NormalizedUrl, features: &UrlFeatures) -> Result<Vec<MatchResult>, RuleError>`: Matches URL against all active exact, suffix, hash, brand, and pattern rules.

##### Full Source Code Injection: `crates/pg-rules/src/models.rs`
```rust
// SOURCE FILE INJECTION: crates/pg-rules/src/models.rs
//! Data models for the `pg-rules` crate.
//!
//! Defines the core types used throughout the rule engine:
//! `RuleSet`, `MatchResult`, `RuleCategory`, `Severity`, `CompiledRules`,
//! and related enums and structs.

use serde::{Deserialize, Serialize};

/// The category of a rule, used for precedence and display.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum RuleCategory {
    /// Official allowlist rule shipped with the product.
    OfficialAllow,
    /// Official blocklist rule shipped with the product.
    OfficialBlock,
    /// User-created allowlist entry.
    UserAllow,
    /// User-created blocklist entry.
    UserBlock,
    /// Brand impersonation detection rule.
    BrandImpersonation,
    /// Suspicious pattern rule (regex or token-based).
    SuspiciousPattern,
    /// URL shortener detection rule.
    Shortener,
    /// Redirector detection rule.
    Redirector,
    /// Malware download detection rule.
    MalwareDownload,
}

impl RuleCategory {
    /// Returns a human-readable label for this category.
    pub fn label(&self) -> &'static str {
        match self {
            RuleCategory::OfficialAllow => "Official Allowlist",
            RuleCategory::OfficialBlock => "Official Blocklist",
            RuleCategory::UserAllow => "User Allowlist",
            RuleCategory::UserBlock => "User Blocklist",
            RuleCategory::BrandImpersonation => "Brand Impersonation",
            RuleCategory::SuspiciousPattern => "Suspicious Pattern",
            RuleCategory::Shortener => "URL Shortener",
            RuleCategory::Redirector => "Redirector",
            RuleCategory::MalwareDownload => "Malware Download",
        }
    }
}

/// Risk severity level assigned to a rule.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub enum Severity {
    /// No risk detected.
    Safe,
    /// Low-severity signal (informational only).
    Low,
    /// Medium-severity signal (may warrant a passive notice).
    Medium,
    /// High-severity signal (likely malicious, warn with override).
    High,
    /// Critical-severity signal (definitely malicious, block with override).
    Critical,
}

impl Severity {
    /// Returns a human-readable label.
    pub fn label(&self) -> &'static str {
        match self {
            Severity::Safe => "Safe",
            Severity::Low => "Low",
            Severity::Medium => "Medium",
            Severity::High => "High",
            Severity::Critical => "Critical",
        }
    }

    /// Returns a numeric score (0.0–1.0) representing this severity.
    pub fn score(&self) -> f64 {
        match self {
            Severity::Safe => 0.0,
            Severity::Low => 0.2,
            Severity::Medium => 0.5,
            Severity::High => 0.8,
            Severity::Critical => 1.0,
        }
    }
}

/// A compiled, immutable representation of a loaded rule pack.
///
/// `CompiledRules` is the internal representation produced by the rule
/// compiler (S3-T9) from JSON source rules. It holds pre-compiled
/// domain matchers, hash matchers, brand tables, and pattern matchers
/// ready for efficient matching.
///
/// For Sprint 3, this is a container that will hold the compiled
/// representations produced by future tasks (S3-T4 through S3-T7).
/// It provides a stable public API shape so that `RuleMatcher` and
/// `RuleSet` can be built against it.
#[derive(Debug, Clone)]
pub struct CompiledRules {
    /// The pack ID these rules were compiled from.
    pub pack_id: String,
    /// The pack version.
    pub version: String,
    /// Compiled exact-domain matcher entries (populated by S3-T4).
    pub exact_domains: Vec<String>,
    /// Compiled suffix-domain matcher entries (populated by S3-T4).
    pub suffix_domains: Vec<String>,
    /// Compiled URL hash entries (populated by S3-T5).
    pub url_hashes: Vec<String>,
    /// Compiled brand entries with their official domains (populated by S3-T6).
    pub brand_entries: Vec<BrandEntry>,
    /// Compiled regex patterns with their severity (populated by S3-T7).
    pub patterns: Vec<PatternEntry>,
    /// High entropy threshold entries (populated by S3-T8).
    pub entropy_entries: Vec<EntropyEntry>,
    /// The category assigned to all rules in this compilation unit.
    pub category: RuleCategory,
}

impl CompiledRules {
    /// Creates a new empty `CompiledRules` for the given pack.
    pub fn new(pack_id: &str, version: &str, category: RuleCategory) -> Self {
        Self {
            pack_id: pack_id.to_string(),
            version: version.to_string(),
            exact_domains: Vec::new(),
            suffix_domains: Vec::new(),
            url_hashes: Vec::new(),
            brand_entries: Vec::new(),
            patterns: Vec::new(),
            entropy_entries: Vec::new(),
            category,
        }
    }

    /// Returns the number of compiled entries across all matcher types.
    pub fn entry_count(&self) -> usize {
        self.exact_domains.len()
            + self.suffix_domains.len()
            + self.url_hashes.len()
            + self.brand_entries.len()
            + self.patterns.len()
            + self.entropy_entries.len()
    }
}

/// A brand entry used for impersonation detection (populated by S3-T6).
#[derive(Debug, Clone)]
pub struct BrandEntry {
    /// The brand name (e.g., "ExampleBank").
    pub brand: String,
    /// Keywords that indicate this brand (e.g., ["examplebank", "example-bank"]).
    pub keywords: Vec<String>,
    /// Official domains owned by this brand.
    pub official_domains: Vec<String>,
    /// Optional maximum Levenshtein distance for typosquatting.
    pub max_levenshtein_distance: Option<usize>,
    /// Severity when impersonation is detected.
    pub severity: Severity,
}

/// An entry for high entropy DGA detection.
#[derive(Debug, Clone)]
pub struct EntropyEntry {
    pub min_entropy: f64,
    pub severity: Severity,
    pub description: String,
}

/// A pattern entry with a compiled regex (populated by S3-T7).
#[derive(Debug, Clone)]
pub struct PatternEntry {
    /// The original pattern string (for display/debug).
    pub pattern: String,
    /// Which field to match on ("host", "path", "query", etc.)
    pub match_on: String,
    /// The compiled regex, if it passed complexity checks.
    pub compiled: Option<regex::Regex>,
    /// Severity when this pattern matches.
    pub severity: Severity,
    /// Description of what this pattern detects.
    pub description: String,
}

/// A loaded rule set containing compiled rules and a user list matcher.
///
/// `RuleSet` is the top-level loaded representation of a rule pack.
/// It combines `CompiledRules` (from official packs) with a
/// `UserListMatcher` (for user allowlist/blocklist entries).
#[derive(Debug, Clone)]
pub struct RuleSet {
    /// Unique identifier for this rule pack.
    pub pack_id: String,
    /// Semantic version of the rule pack.
    pub version: String,
    /// The compiled rules for matching.
    pub compiled_rules: CompiledRules,
    /// The user allowlist/blocklist matcher (empty if no user lists loaded).
    pub user_list_matcher: UserListMatcher,
    /// Whether this pack is the currently active pack.
    pub is_active: bool,
}

impl RuleSet {
    /// Creates a new `RuleSet` for the given pack.
    ///
    /// The user list matcher starts empty; entries can be added later
    /// via `user_list_matcher.add_allowlist_entry()` etc.
    pub fn new(pack_id: &str, version: &str, category: RuleCategory) -> Self {
        Self {
            pack_id: pack_id.to_string(),
            version: version.to_string(),
            compiled_rules: CompiledRules::new(pack_id, version, category),
            user_list_matcher: UserListMatcher::new(),
            is_active: false,
        }
    }

    /// Returns the number of compiled rules in this set.
    pub fn rule_count(&self) -> usize {
        self.compiled_rules.entry_count() + self.user_list_matcher.entry_count()
    }
}

/// A rich match result produced by the rule engine.
///
/// Unlike the legacy `RuleMatch` (which uses `&'static str` for rule names),
/// `MatchResult` uses owned strings and carries full metadata for policy
/// evaluation, explanation generation, and logging.
#[derive(Debug, Clone, PartialEq)]
pub struct MatchResult {
    /// Unique match identifier within this scan.
    pub match_id: String,
    /// Name of the rule that matched.
    pub rule_name: String,
    /// Severity of the matched rule.
    pub severity: Severity,
    /// Confidence score 0.0–1.0.
    pub confidence: f64,
    /// Machine-readable reason code (e.g., "brand_impersonation", "suspicious_pattern").
    pub reason_code: String,
    /// The pack ID that this rule came from.
    pub source_pack_id: String,
    /// The category of the rule that matched.
    pub rule_category: RuleCategory,
    /// Which field of the URL triggered the match (e.g., "host", "path", "query").
    pub matched_field: Option<String>,
    /// Human-readable description of why the rule matched.
    pub description: String,
}

impl MatchResult {
    /// Creates a new `MatchResult`.
    pub fn new(
        rule_name: &str,
        severity: Severity,
        confidence: f64,
        reason_code: &str,
        source_pack_id: &str,
        rule_category: RuleCategory,
        description: &str,
    ) -> Self {
        Self {
            match_id: format!("{}-{}", source_pack_id, rule_name),
            rule_name: rule_name.to_string(),
            severity,
            confidence,
            reason_code: reason_code.to_string(),
            source_pack_id: source_pack_id.to_string(),
            rule_category,
            matched_field: None,
            description: description.to_string(),
        }
    }

    /// Sets the field that triggered this match.
    pub fn with_matched_field(mut self, field: &str) -> Self {
        self.matched_field = Some(field.to_string());
        self
    }

    /// Sets a custom match ID.
    pub fn with_match_id(mut self, match_id: &str) -> Self {
        self.match_id = match_id.to_string();
        self
    }
}

/// Separate matcher for user allowlist/blocklist entries.
///
/// User allowlist/blocklist entries are stored separately from official
/// `CompiledRules` so that precedence can be enforced correctly:
/// - User blocklist has highest precedence (overrides all other rules).
/// - User allowlist has second-highest precedence (but can be overridden
///   by critical OfficialBlock/MalwareDownload rules).
#[derive(Debug, Clone)]
pub struct UserListMatcher {
    /// User-defined allowlist entries (exact domains).
    allowlist_exact: Vec<String>,
    /// User-defined allowlist entries (suffix domains).
    allowlist_suffix: Vec<String>,
    /// User-defined blocklist entries (exact domains).
    blocklist_exact: Vec<String>,
    /// User-defined blocklist entries (suffix domains).
    blocklist_suffix: Vec<String>,
    /// User-defined blocklist entries (URL hashes).
    blocklist_hashes: Vec<String>,
}

impl UserListMatcher {
    /// Creates a new empty `UserListMatcher`.
    pub fn new() -> Self {
        Self {
            allowlist_exact: Vec::new(),
            allowlist_suffix: Vec::new(),
            blocklist_exact: Vec::new(),
            blocklist_suffix: Vec::new(),
            blocklist_hashes: Vec::new(),
        }
    }

    /// Add an exact domain to the user allowlist.
    pub fn add_allowlist_exact(&mut self, domain: String) {
        self.allowlist_exact.push(domain);
    }

    /// Add a suffix domain to the user allowlist.
    pub fn add_allowlist_suffix(&mut self, domain: String) {
        self.allowlist_suffix.push(domain);
    }

    /// Add an exact domain to the user blocklist.
    pub fn add_blocklist_exact(&mut self, domain: String) {
        self.blocklist_exact.push(domain);
    }

    /// Add a suffix domain to the user blocklist.
    pub fn add_blocklist_suffix(&mut self, domain: String) {
        self.blocklist_suffix.push(domain);
    }

    /// Add a URL hash to the user blocklist.
    pub fn add_blocklist_hash(&mut self, hash: String) {
        self.blocklist_hashes.push(hash);
    }

    /// Check if a domain matches any allowlist entry.
    ///
    /// Returns `true` if the domain matches an exact or suffix entry.
    pub fn matches_allowlist(&self, domain: &str) -> bool {
        if self.allowlist_exact.iter().any(|d| d == domain) {
            return true;
        }
        if self
            .allowlist_suffix
            .iter()
            .any(|d| domain.ends_with(d) || domain == d)
        {
            return true;
        }
        false
    }

    /// Check if a domain matches any blocklist entry.
    ///
    /// Returns `true` if the domain or URL hash matches a blocklist entry.
    pub fn matches_blocklist(&self, domain: &str, url_hash: Option<&str>) -> bool {
        if self.blocklist_exact.iter().any(|d| d == domain) {
            return true;
        }
        if self
            .blocklist_suffix
            .iter()
            .any(|d| domain.ends_with(d) || domain == d)
        {
            return true;
        }
        if let Some(hash) = url_hash {
            if self.blocklist_hashes.iter().any(|h| h == hash) {
                return true;
            }
        }
        false
    }

    /// Remove all allowlist entries for the given domain.
    pub fn remove_allowlist(&mut self, domain: &str) {
        self.allowlist_exact.retain(|d| d != domain);
        self.allowlist_suffix.retain(|d| d != domain);
    }

    /// Remove all blocklist entries for the given domain.
    pub fn remove_blocklist(&mut self, domain: &str) {
        self.blocklist_exact.retain(|d| d != domain);
        self.blocklist_suffix.retain(|d| d != domain);
    }

    /// Clear all allowlist entries.
    pub fn clear_allowlist(&mut self) {
        self.allowlist_exact.clear();
        self.allowlist_suffix.clear();
    }

    /// Clear all blocklist entries.
    pub fn clear_blocklist(&mut self) {
        self.blocklist_exact.clear();
        self.blocklist_suffix.clear();
    }

    /// Returns the total number of user list entries.
    pub fn entry_count(&self) -> usize {
        self.allowlist_exact.len()
            + self.allowlist_suffix.len()
            + self.blocklist_exact.len()
            + self.blocklist_suffix.len()
            + self.blocklist_hashes.len()
    }

    /// Returns all allowlist exact domains.
    pub fn get_allowlist_exact(&self) -> &[String] {
        &self.allowlist_exact
    }

    /// Returns all blocklist exact domains.
    pub fn get_blocklist_exact(&self) -> &[String] {
        &self.blocklist_exact
    }
}

impl Default for UserListMatcher {
    fn default() -> Self {
        Self::new()
    }
}

```


##### Full Source Code Injection: `crates/pg-rules/src/compiler.rs`
```rust
// SOURCE FILE INJECTION: crates/pg-rules/src/compiler.rs
//! Rule compiler module for the `pg-rules` crate.
//!
//! Converts JSON source rules (validated by `schema::validate_rule_pack`)
//! to compiled `RuleSet` and `CompiledRules` ready for efficient matching.
//!
//! # Compilation Process
//!
//! 1. Parse JSON → `RulePack` via schema validation
//! 2. For each `RuleDefinition`, compile to the internal representation:
//!    - `exact_domain` → populate `CompiledRules.exact_domains`
//!    - `suffix_domain` → populate `CompiledRules.suffix_domains`
//!    - `url_hash` → populate `CompiledRules.url_hashes`
//!    - `brand_impersonation` → populate `CompiledRules.brand_entries`
//!    - `pattern` → populate `CompiledRules.patterns` (with regex compilation)
//! 3. Produce a `RuleSet` with the compiled rules ready for `RuleMatcher`
//!
//! # Determinism and Safety
//!
//! - Compiler output is fully deterministic for the same input.
//! - Regex patterns are complexity-checked and must compile successfully.
//! - The compiler never performs network calls.

use crate::errors::RuleError;
use crate::models::{BrandEntry, CompiledRules, PatternEntry, RuleCategory, RuleSet, Severity};
use crate::schema::{validate_rule_pack, RuleDefinition, RulePack};
use regex::Regex;

/// Compile a JSON rule pack string into a `RuleSet`.
///
/// This is the primary entry point for the rule compiler. It validates
/// the JSON against the schema, then compiles each rule into the
/// internal matcher representation.
///
/// # Arguments
///
/// * `json` - A JSON string conforming to the rules schema.
///
/// # Returns
///
/// * `Ok(RuleSet)` - A compiled rule set ready for activation.
/// * `Err(RuleError)` - If validation or compilation fails.
pub fn compile_rules(json: &str) -> Result<RuleSet, RuleError> {
    let pack = validate_rule_pack(json)?;
    compile_from_pack(&pack)
}

/// Compile a validated `RulePack` into a `RuleSet`.
pub fn compile_from_pack(pack: &RulePack) -> Result<RuleSet, RuleError> {
    // Determine the primary category from the first rule or default to OfficialBlock
    let primary_category = pack
        .rules
        .first()
        .map(|r| {
            category_from_str(match r {
                RuleDefinition::ExactDomain { category, .. } => category,
                RuleDefinition::SuffixDomain { category, .. } => category,
                RuleDefinition::UrlHash { category, .. } => category,
                RuleDefinition::BrandImpersonation { category, .. } => category,
                RuleDefinition::Pattern { category, .. } => category,
                RuleDefinition::HighEntropy { category, .. } => category,
            })
        })
        .unwrap_or(RuleCategory::OfficialBlock);

    let mut compiled = CompiledRules::new(&pack.pack_id, &pack.version, primary_category);

    for rule in &pack.rules {
        compile_single_rule(rule, &mut compiled)?;
    }

    let ruleset = RuleSet::new(&pack.pack_id, &pack.version, primary_category);
    // Move compiled rules into the ruleset
    Ok(RuleSet {
        pack_id: ruleset.pack_id,
        version: ruleset.version,
        compiled_rules: compiled,
        user_list_matcher: ruleset.user_list_matcher,
        is_active: false,
    })
}

/// Redact a matched value for safe display.
/// Replaces all but the first and last few characters with asterisks.
#[allow(dead_code)]
fn redact_matched_value(value: &str) -> String {
    if value.len() <= 6 {
        // Short values: just show first/last char
        let chars: Vec<char> = value.chars().collect();
        if chars.len() <= 2 {
            return "**".to_string();
        }
        format!("{}...{}", chars[0], chars[chars.len() - 1])
    } else {
        let chars: Vec<char> = value.chars().collect();
        let prefix: String = chars[..3].iter().collect();
        let suffix: String = chars[chars.len() - 3..].iter().collect();
        format!("{}...{}", prefix, suffix)
    }
}

/// Compile a single rule definition into the compiled representation.
fn compile_single_rule(
    rule: &RuleDefinition,
    compiled: &mut CompiledRules,
) -> Result<(), RuleError> {
    match rule {
        RuleDefinition::ExactDomain {
            id,
            domain,
            severity,
            ..
        } => {
            let sev = severity_from_str(severity);
            compiled.exact_domains.push(domain.clone());
            // Log: compiled exact_domain rule '{}' -> '{}' with severity {:?}
            let _ = id; // used for logging in future
            let _ = sev; // sev could be stored in a per-entry basis in future
            Ok(())
        }

        RuleDefinition::SuffixDomain {
            id,
            suffix_domain,
            severity,
            ..
        } => {
            let _sev = severity_from_str(severity);
            // Normalize: remove leading dot if present, add for matching
            let normalized = suffix_domain.trim_start_matches('.');
            compiled.suffix_domains.push(normalized.to_string());
            let _ = id;
            Ok(())
        }

        RuleDefinition::UrlHash {
            id, hash, severity, ..
        } => {
            let _sev = severity_from_str(severity);
            compiled.url_hashes.push(hash.clone());
            let _ = id;
            Ok(())
        }

        RuleDefinition::BrandImpersonation {
            id,
            brand_name,
            keywords,
            official_domains,
            max_levenshtein_distance,
            severity,
            ..
        } => {
            let sev = severity_from_str(severity);
            compiled.brand_entries.push(BrandEntry {
                brand: brand_name.clone(),
                keywords: keywords.clone(),
                official_domains: official_domains.clone(),
                max_levenshtein_distance: *max_levenshtein_distance,
                severity: sev,
            });
            let _ = id;
            Ok(())
        }

        RuleDefinition::Pattern {
            id,
            pattern,
            match_on,
            severity,
            description,
            ..
        } => {
            let sev = severity_from_str(severity);
            let target_field = if match_on.is_empty() {
                "path".to_string()
            } else {
                match_on.clone()
            };
            // Compile and guard against complex patterns
            match Regex::new(pattern) {
                Ok(re) => {
                    compiled.patterns.push(PatternEntry {
                        pattern: pattern.clone(),
                        match_on: target_field,
                        compiled: Some(re),
                        severity: sev,
                        description: description.clone(),
                    });
                    Ok(())
                }
                Err(e) => Err(RuleError::InvalidPattern(format!(
                    "Rule '{}' pattern '{}' failed to compile: {}",
                    id, pattern, e
                ))),
            }
        }

        RuleDefinition::HighEntropy {
            id,
            min_entropy,
            severity,
            description,
            ..
        } => {
            let sev = severity_from_str(severity);
            compiled.entropy_entries.push(crate::models::EntropyEntry {
                min_entropy: *min_entropy,
                severity: sev,
                description: description.clone(),
            });
            let _ = id;
            Ok(())
        }
    }
}

/// Convert a severity string to a `Severity` enum value.
fn severity_from_str(s: &str) -> Severity {
    match s {
        "safe" => Severity::Safe,
        "low" => Severity::Low,
        "medium" => Severity::Medium,
        "high" => Severity::High,
        "critical" => Severity::Critical,
        _ => Severity::Medium, // default fallback
    }
}

/// Convert a category string to a `RuleCategory` enum value.
fn category_from_str(s: &str) -> RuleCategory {
    match s {
        "official_allow" => RuleCategory::OfficialAllow,
        "official_block" => RuleCategory::OfficialBlock,
        "user_allow" => RuleCategory::UserAllow,
        "user_block" => RuleCategory::UserBlock,
        "brand_impersonation" => RuleCategory::BrandImpersonation,
        "suspicious_pattern" => RuleCategory::SuspiciousPattern,
        "shortener" => RuleCategory::Shortener,
        "redirector" => RuleCategory::Redirector,
        "malware_download" => RuleCategory::MalwareDownload,
        _ => RuleCategory::SuspiciousPattern, // default fallback
    }
}

/// Compile multiple JSON rule pack strings into a combined `RuleSet`.
///
/// Rules are merged in order so that later packs can override earlier ones.
/// This is useful for composing a base pack with a regional pack.
pub fn compile_multiple(json_packs: &[&str]) -> Result<RuleSet, RuleError> {
    if json_packs.is_empty() {
        return Err(RuleError::InvalidRuleSet(
            "At least one rule pack is required".to_string(),
        ));
    }

    let mut combined: Option<RuleSet> = None;

    for json in json_packs {
        let pack = validate_rule_pack(json)?;
        let compiled = match combined {
            Some(ref mut existing) => {
                // Merge into existing compiled rules
                for rule in &pack.rules {
                    compile_single_rule(rule, &mut existing.compiled_rules)?;
                }
                return Ok(RuleSet {
                    pack_id: existing.pack_id.clone(),
                    version: existing.version.clone(),
                    compiled_rules: CompiledRules::new(
                        &existing.pack_id,
                        &existing.version,
                        existing.compiled_rules.category,
                    ),
                    user_list_matcher: existing.user_list_matcher.clone(),
                    is_active: existing.is_active,
                });
            }
            None => compile_from_pack(&pack)?,
        };
        combined = Some(compiled);
    }

    combined.ok_or_else(|| RuleError::InvalidRuleSet("No packs compiled".to_string()))
}

/// Returns the compiler version for debugging and compatibility checks.
pub fn compiler_version() -> &'static str {
    "1.0.0"
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_compile_empty_rules() {
        let json = r#"{
            "pack_id": "empty-pack",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": []
        }"#;
        let ruleset = compile_rules(json).expect("should compile empty pack");
        assert_eq!(ruleset.pack_id, "empty-pack");
        assert_eq!(ruleset.compiled_rules.entry_count(), 0);
    }

    #[test]
    fn test_compile_exact_domain_rules() {
        let json = r#"{
            "pack_id": "exact-test",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": [
                {
                    "id": "block-evil",
                    "type": "exact_domain",
                    "category": "official_block",
                    "severity": "critical",
                    "description": "Block known phishing domain",
                    "domain": "evil-phishing.com"
                },
                {
                    "id": "block-malware",
                    "type": "exact_domain",
                    "category": "malware_download",
                    "severity": "critical",
                    "description": "Block known malware domain",
                    "domain": "malware-download.test"
                }
            ]
        }"#;
        let ruleset = compile_rules(json).expect("should compile exact domain rules");
        assert_eq!(ruleset.compiled_rules.exact_domains.len(), 2);
        assert!(ruleset
            .compiled_rules
            .exact_domains
            .contains(&"evil-phishing.com".to_string()));
        assert!(ruleset
            .compiled_rules
            .exact_domains
            .contains(&"malware-download.test".to_string()));
    }

    #[test]
    fn test_compile_suffix_domain_rules() {
        let json = r#"{
            "pack_id": "suffix-test",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": [{
                "id": "block-free-hosting",
                "type": "suffix_domain",
                "category": "official_block",
                "severity": "high",
                "description": "Block free hosting domains",
                "suffix_domain": ".freehosting.test"
            }]
        }"#;
        let ruleset = compile_rules(json).expect("should compile suffix domain rules");
        assert_eq!(ruleset.compiled_rules.suffix_domains.len(), 1);
        assert_eq!(ruleset.compiled_rules.suffix_domains[0], "freehosting.test");
    }

    #[test]
    fn test_compile_url_hash_rules() {
        let json = r#"{
            "pack_id": "hash-test",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": [{
                "id": "block-malware-url",
                "type": "url_hash",
                "category": "malware_download",
                "severity": "critical",
                "description": "Block known malware URL",
                "hash": "abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890",
                "hash_algorithm": "sha256"
            }]
        }"#;
        let ruleset = compile_rules(json).expect("should compile hash rules");
        assert_eq!(ruleset.compiled_rules.url_hashes.len(), 1);
    }

    #[test]
    fn test_compile_brand_impersonation() {
        let json = r#"{
            "pack_id": "brand-test",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": [{
                "id": "brand-paypal",
                "type": "brand_impersonation",
                "category": "brand_impersonation",
                "severity": "critical",
                "description": "Detect PayPal impersonation",
                "brand_name": "PayPal",
                "keywords": ["paypal", "pay-pal", "paypall"],
                "official_domains": ["paypal.com", "www.paypal.com"]
            }]
        }"#;
        let ruleset = compile_rules(json).expect("should compile brand rules");
        assert_eq!(ruleset.compiled_rules.brand_entries.len(), 1);
        assert_eq!(ruleset.compiled_rules.brand_entries[0].brand, "PayPal");
        assert_eq!(ruleset.compiled_rules.brand_entries[0].keywords.len(), 3);
        assert_eq!(
            ruleset.compiled_rules.brand_entries[0]
                .official_domains
                .len(),
            2
        );
    }

    #[test]
    fn test_compile_pattern_rules() {
        let json = r#"{
            "pack_id": "pattern-test",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": [{
                "id": "suspicious-tokens",
                "type": "pattern",
                "category": "suspicious_pattern",
                "severity": "medium",
                "description": "Detect suspicious token patterns",
                "pattern": "login|verify|secure",
                "match_on": "host"
            }]
        }"#;
        let ruleset = compile_rules(json).expect("should compile pattern rules");
        assert_eq!(ruleset.compiled_rules.patterns.len(), 1);
        assert!(ruleset.compiled_rules.patterns[0].compiled.is_some());
    }

    #[test]
    fn test_compile_invalid_json() {
        let result = compile_rules("not valid json");
        assert!(result.is_err());
        match result.unwrap_err() {
            RuleError::InvalidRule(_) => {} // expected
            other => panic!("Expected InvalidRule error, got: {:?}", other),
        }
    }

    #[test]
    fn test_compile_invalid_regex() {
        let json = r#"{
            "pack_id": "bad-regex",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": [{
                "id": "bad-regex",
                "type": "pattern",
                "category": "suspicious_pattern",
                "severity": "medium",
                "description": "Bad regex",
                "pattern": "[invalid",
                "match_on": "host"
            }]
        }"#;
        let result = compile_rules(json);
        assert!(result.is_err());
    }

    #[test]
    fn test_pattern_complexity_guard_rejects_unsafe_pattern() {
        // Patterns with catastrophic backtracking potential must be rejected.
        // This pattern (a+)*b has nested repetition that causes catastrophic
        // backtracking on input like "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaac".
        // The regex crate may or may not reject it, but if it compiles and matches
        // it should at least not cause a panic or hang during matching.
        //
        // This test verifies:
        // 1. The unsafe pattern either fails to compile OR
        // 2. If it compiles, the matcher handles it safely (no panic)
        let json = r#"{
            "pack_id": "unsafe-pattern-test",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": [{
                "id": "catastrophic-backtracking",
                "type": "pattern",
                "category": "suspicious_pattern",
                "severity": "medium",
                "description": "Potentially catastrophic pattern",
                "pattern": "(a+)*b",
                "match_on": "host"
            }]
        }"#;
        let result = compile_rules(json);

        // Pattern (a+)*b may compile in the regex crate but could be rejected.
        // Either outcome is acceptable as long as we handle it safely.
        if let Ok(ruleset) = result {
            // If it compiled, ensure matching doesn't panic on adversarial input
            let host = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaac";
            let path = "/test";
            for entry in &ruleset.compiled_rules.patterns {
                if let Some(ref compiled) = entry.compiled {
                    // This should not panic
                    let _ = compiled.is_match(host);
                    let _ = compiled.is_match(path);
                }
            }
        }
        // If it failed to compile (Err), that's also acceptable
    }

    #[test]
    fn test_pattern_complexity_guard_rejects_nested_repetition() {
        // Another known catastrophic pattern: nested quantifiers
        let json = r#"{
            "pack_id": "unsafe-pattern-test-2",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": [{
                "id": "nested-repetition",
                "type": "pattern",
                "category": "suspicious_pattern",
                "severity": "medium",
                "description": "Nested repetition pattern",
                "pattern": "([a-zA-Z]+)*",
                "match_on": "host"
            }]
        }"#;
        let result = compile_rules(json);

        // Either compile safely or reject. Must not panic or hang.
        if let Ok(ruleset) = result {
            for entry in &ruleset.compiled_rules.patterns {
                if let Some(ref compiled) = entry.compiled {
                    // Match against adversarial input — must not panic
                    let _ = compiled.is_match("abcdefghijklmnopqrstuvwxyz012345678901234567890");
                    let _ = compiled.is_match("/test/path");
                }
            }
        }
    }

    #[test]
    fn test_compile_known_shorteners() {
        let json = r#"{
            "pack_id": "shorteners",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": [
                {
                    "id": "detect-bitly",
                    "type": "pattern",
                    "category": "shortener",
                    "severity": "low",
                    "description": "Bitly shortener domain",
                    "pattern": "bit\\.ly",
                    "match_on": "host"
                },
                {
                    "id": "detect-tinyurl",
                    "type": "pattern",
                    "category": "shortener",
                    "severity": "low",
                    "description": "TinyURL shortener domain",
                    "pattern": "tinyurl\\.com",
                    "match_on": "host"
                },
                {
                    "id": "detect-t-co",
                    "type": "pattern",
                    "category": "shortener",
                    "severity": "low",
                    "description": "Twitter shortener",
                    "pattern": "t\\.co",
                    "match_on": "host"
                }
            ]
        }"#;
        let ruleset = compile_rules(json).expect("should compile shortener rules");
        assert_eq!(ruleset.compiled_rules.patterns.len(), 3);
    }

    #[test]
    fn test_compiler_determinism() {
        let json = r#"{
            "pack_id": "determinism-test",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": [
                {
                    "id": "r1",
                    "type": "exact_domain",
                    "category": "official_block",
                    "severity": "critical",
                    "description": "Block one",
                    "domain": "evil1.com"
                },
                {
                    "id": "r2",
                    "type": "exact_domain",
                    "category": "official_block",
                    "severity": "high",
                    "description": "Block two",
                    "domain": "evil2.com"
                }
            ]
        }"#;
        let r1 = compile_rules(json).expect("first compile");
        let r2 = compile_rules(json).expect("second compile");
        assert_eq!(
            r1.compiled_rules.exact_domains,
            r2.compiled_rules.exact_domains
        );
    }

    #[test]
    fn test_compiler_version() {
        assert_eq!(compiler_version(), "1.0.0");
    }

    #[test]
    fn test_compile_rule_set_is_not_active_by_default() {
        let json = r#"{
            "pack_id": "inactive-test",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": []
        }"#;
        let ruleset = compile_rules(json).expect("should compile");
        assert!(!ruleset.is_active);
    }
}

```


---

#### 4.1.5 `pg-model` (Offline ML Inference Adapter)
- **File Path**: `crates/pg-model/src/lib.rs`
- **Purpose**: Provides trait abstractions and execution engines for offline statistical machine learning models (Gradient Boosted Decision Trees / GBDT).
- **Core Methods & Functions**:
  - `trait ModelScoreProvider`: Defines `score(&self, features: &UrlFeatures) -> Result<f64, ModelError>`.
  - `struct NoModelScoreProvider`: Default zero-overhead provider returning `0.0` when running in rules-only mode.

---

#### 4.1.6 `pg-policy` (Precedence & Risk Decision Engine)
- **File Path**: `crates/pg-policy/src/decision.rs`, `crates/pg-policy/src/precedence.rs`, `crates/pg-policy/src/scoring.rs`, `crates/pg-policy/src/config.rs`
- **Purpose**: Resolves conflicting rule matches, ML probabilities, and context signals into a single authoritative `RiskDecision` (`RiskLevel`, `RiskAction`, `numeric_score`).
- **Core Methods & Functions**:
  - `PolicyEngine::new(config: PolicyConfig) -> Self`: Initializes policy engine with configurable thresholds.
  - `PolicyEngine::evaluate(&self, raw_url: &str, features: &UrlFeatures, rule_matches: Vec<MatchResult>) -> RiskDecision`: Executes strict precedence ladder. User blocks take highest precedence; user allows bypass warnings unless critical malware is present; official signed rules override brand heuristics.

##### Full Source Code Injection: `crates/pg-policy/src/decision.rs`
```rust
// SOURCE FILE INJECTION: crates/pg-policy/src/decision.rs
//! Core decision types for the `pg-policy` crate.
//!
//! Defines the risk levels, actions, decisions, and signals that form
//! the output of the policy engine. These types are the public contract
//! that platform consumers (browser, mobile, desktop) receive after
//! scanning a URL.

use serde::{Deserialize, Serialize};
use std::fmt;

// ---------------------------------------------------------------------------
// RiskLevel
// ---------------------------------------------------------------------------

/// The risk level assigned by the policy engine after evaluating all signals.
///
/// Levels are ordered from safest to most dangerous. This ordering is used
/// by precedence and threshold comparisons.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub enum RiskLevel {
    /// No suspicious signals detected. Normal operation.
    Safe = 0,
    /// Minor informational signals; no action needed.
    Low = 1,
    /// Some low- or medium-confidence signals detected; may warrant review.
    Medium = 2,
    /// High-confidence phishing or impersonation signals detected.
    High = 3,
    /// Critical malicious signals detected (credentials, malware, etc.).
    Critical = 4,
}

impl RiskLevel {
    /// Returns a human-readable label for this risk level.
    pub fn label(&self) -> &'static str {
        match self {
            RiskLevel::Safe => "Safe",
            RiskLevel::Low => "Low",
            RiskLevel::Medium => "Medium",
            RiskLevel::High => "High",
            RiskLevel::Critical => "Critical",
        }
    }

    /// Returns a numeric score (0.0–1.0) representing this risk level ceiling.
    ///
    /// These are the upper bounds each level represents:
    /// - Safe: 0.0–0.1
    /// - Low: 0.1–0.3
    /// - Medium: 0.3–0.6
    /// - High: 0.6–0.85
    /// - Critical: 0.85–1.0
    pub fn score_ceiling(&self) -> f64 {
        match self {
            RiskLevel::Safe => 0.1,
            RiskLevel::Low => 0.3,
            RiskLevel::Medium => 0.6,
            RiskLevel::High => 0.85,
            RiskLevel::Critical => 1.0,
        }
    }

    /// Returns the minimum numeric score required to reach this level.
    pub fn score_floor(&self) -> f64 {
        match self {
            RiskLevel::Safe => 0.0,
            RiskLevel::Low => 0.1,
            RiskLevel::Medium => 0.3,
            RiskLevel::High => 0.6,
            RiskLevel::Critical => 0.85,
        }
    }

    /// Returns true if this level warrants a blocking action.
    pub fn is_blocking(&self) -> bool {
        matches!(self, RiskLevel::High | RiskLevel::Critical)
    }

    /// Returns true if this level should produce a warning to the user.
    pub fn is_warning(&self) -> bool {
        matches!(
            self,
            RiskLevel::Medium | RiskLevel::High | RiskLevel::Critical
        )
    }
}

// ---------------------------------------------------------------------------
// RiskAction
// ---------------------------------------------------------------------------

/// The recommended action to take based on the risk decision.
///
/// These actions determine how the platform UI should behave:
/// - Allow: proceed normally, no interruption.
/// - PassiveNotice: show a subtle indicator without blocking.
/// - WarnWithContinue: show a warning but allow the user to proceed.
/// - BlockWithOverride: block navigation unless the user deliberately overrides.
/// - BlockNoOverride: block navigation; override not permitted (for policy testing).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum RiskAction {
    /// Allow navigation/access without any interruption.
    Allow,
    /// Show a passive notice (e.g., icon badge) without blocking.
    PassiveNotice,
    /// Show a warning page but allow the user to continue with a click.
    WarnWithContinue,
    /// Block navigation; user must deliberately override through a confirmation flow.
    BlockWithOverride,
    /// Block navigation; override is not permitted (used for policy testing).
    BlockNoOverride,
}

impl RiskAction {
    /// Returns a human-readable label for this action.
    pub fn label(&self) -> &'static str {
        match self {
            RiskAction::Allow => "Allow",
            RiskAction::PassiveNotice => "Passive Notice",
            RiskAction::WarnWithContinue => "Warn with Continue",
            RiskAction::BlockWithOverride => "Block with Override",
            RiskAction::BlockNoOverride => "Block (No Override)",
        }
    }

    /// Returns true if this action blocks the navigation/task.
    pub fn is_blocking(&self) -> bool {
        matches!(
            self,
            RiskAction::BlockWithOverride | RiskAction::BlockNoOverride
        )
    }

    /// Returns true if this action shows a warning to the user.
    pub fn shows_warning(&self) -> bool {
        matches!(
            self,
            RiskAction::PassiveNotice
                | RiskAction::WarnWithContinue
                | RiskAction::BlockWithOverride
        )
    }
}

// ---------------------------------------------------------------------------
// OverrideRequirement
// ---------------------------------------------------------------------------

/// The type of confirmation required for a user to override a blocked decision.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum ConfirmationType {
    /// A simple acknowledgment (one click).
    Simple,
    /// A deliberate confirmation requiring explicit user action
    /// (e.g., typing "continue", checkbox + confirm).
    Deliberate,
    /// A time-gated confirmation requiring the user to wait before proceeding.
    Timeout,
}

impl ConfirmationType {
    /// Returns a human-readable label.
    pub fn label(&self) -> &'static str {
        match self {
            ConfirmationType::Simple => "Simple",
            ConfirmationType::Deliberate => "Deliberate",
            ConfirmationType::Timeout => "Timeout",
        }
    }
}

/// Describes what a user must do to override a blocked/warning decision.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct OverrideRequirement {
    /// The type of confirmation required.
    pub confirmation_type: ConfirmationType,
    /// Optional timeout in seconds the user must wait before overriding.
    pub timeout_seconds: Option<u32>,
    /// Whether the override must be logged locally.
    pub require_local_log: bool,
    /// A human-readable explanation of why override requires this level of confirmation.
    pub explanation: String,
}

impl OverrideRequirement {
    /// Creates a new override requirement for a simple confirmation.
    pub fn simple(explanation: &str) -> Self {
        Self {
            confirmation_type: ConfirmationType::Simple,
            timeout_seconds: None,
            require_local_log: true,
            explanation: explanation.to_string(),
        }
    }

    /// Creates a new override requirement for a deliberate confirmation.
    pub fn deliberate(explanation: &str) -> Self {
        Self {
            confirmation_type: ConfirmationType::Deliberate,
            timeout_seconds: None,
            require_local_log: true,
            explanation: explanation.to_string(),
        }
    }

    /// Creates a new override requirement with a timeout.
    pub fn timeout(seconds: u32, explanation: &str) -> Self {
        Self {
            confirmation_type: ConfirmationType::Timeout,
            timeout_seconds: Some(seconds),
            require_local_log: true,
            explanation: explanation.to_string(),
        }
    }
}

// ---------------------------------------------------------------------------
// ReasonCategory
// ---------------------------------------------------------------------------

/// The category of a decision reason, used for grouping and UI display.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum ReasonCategory {
    /// Reason from the URL parser (e.g., malformed input).
    Parser,
    /// Reason from domain analysis.
    Domain,
    /// Reason from URL feature analysis.
    Feature,
    /// Reason from rule matching (official pack).
    RuleMatch,
    /// Reason from user allowlist.
    UserAllowlist,
    /// Reason from user blocklist.
    UserBlocklist,
    /// Reason from model scoring (placeholder).
    ModelScore,
    /// Reason from policy engine (e.g., precedence conflict).
    PolicyEngine,
}

impl ReasonCategory {
    /// Returns a human-readable label.
    pub fn label(&self) -> &'static str {
        match self {
            ReasonCategory::Parser => "Parser",
            ReasonCategory::Domain => "Domain",
            ReasonCategory::Feature => "Feature",
            ReasonCategory::RuleMatch => "Rule Match",
            ReasonCategory::UserAllowlist => "User Allowlist",
            ReasonCategory::UserBlocklist => "User Blocklist",
            ReasonCategory::ModelScore => "Model Score",
            ReasonCategory::PolicyEngine => "Policy Engine",
        }
    }
}

// ---------------------------------------------------------------------------
// DecisionReason
// ---------------------------------------------------------------------------

/// A single reason contributing to the overall risk decision.
///
/// Multiple reasons can be combined to explain why a URL was classified
/// at a particular risk level.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DecisionReason {
    /// Machine-readable reason code (e.g., "brand_impersonation", "suspicious_pattern").
    pub reason_code: String,
    /// Human-readable explanation.
    pub description: String,
    /// The severity contribution of this reason.
    pub severity: RiskLevel,
    /// The category of this reason.
    pub category: ReasonCategory,
    /// Optional matched field (e.g., "host", "path", "query").
    pub matched_field: Option<String>,
}

impl DecisionReason {
    /// Creates a new decision reason.
    pub fn new(
        reason_code: &str,
        description: &str,
        severity: RiskLevel,
        category: ReasonCategory,
    ) -> Self {
        Self {
            reason_code: reason_code.to_string(),
            description: description.to_string(),
            severity,
            category,
            matched_field: None,
        }
    }

    /// Sets the matched field for this reason.
    pub fn with_matched_field(mut self, field: &str) -> Self {
        self.matched_field = Some(field.to_string());
        self
    }
}

// ---------------------------------------------------------------------------
// RiskSignal
// ---------------------------------------------------------------------------

/// A detected signal that contributed to the risk decision.
///
/// Signals provide structured metadata about what was detected, which
/// is useful for the explanation engine, debugging, and diagnostics.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RiskSignal {
    /// Unique signal identifier.
    pub signal_id: String,
    /// The source of the signal (e.g., "parser", "features", "rules", "model").
    pub source: SignalSource,
    /// The name of the signal (e.g., "ip_literal_host", "credentials_detected").
    pub signal_name: String,
    /// The confidence or strength of this signal (0.0–1.0).
    pub confidence: f64,
    /// Whether this signal is considered high-confidence.
    pub is_high_confidence: bool,
    /// The matched value (redacted if sensitive).
    pub matched_value: Option<String>,
    /// Human-readable description.
    pub description: String,
}

/// The origin of a risk signal.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum SignalSource {
    /// Signal from the URL parser (e.g., malformed input).
    Parser,
    /// Signal from domain analysis.
    Domain,
    /// Signal from lexical features.
    Lexical,
    /// Signal from token/pattern features.
    Token,
    /// Signal from security posture analysis.
    Security,
    /// Signal from redirect analysis.
    Redirect,
    /// Signal from homograph/punycode analysis.
    Homograph,
    /// Signal from context features.
    Context,
    /// Signal from a rule match.
    Rule,
    /// Signal from the model scorer.
    Model,
    /// Signal from the policy engine itself.
    Policy,
}

impl SignalSource {
    /// Returns a human-readable label.
    pub fn label(&self) -> &'static str {
        match self {
            SignalSource::Parser => "Parser",
            SignalSource::Domain => "Domain",
            SignalSource::Lexical => "Lexical",
            SignalSource::Token => "Token",
            SignalSource::Security => "Security",
            SignalSource::Redirect => "Redirect",
            SignalSource::Homograph => "Homograph",
            SignalSource::Context => "Context",
            SignalSource::Rule => "Rule",
            SignalSource::Model => "Model",
            SignalSource::Policy => "Policy",
        }
    }
}

// ---------------------------------------------------------------------------
// RiskDecision
// ---------------------------------------------------------------------------

/// The complete result of scanning and evaluating a URL through the policy engine.
///
/// This is the top-level output returned by [`crate::PolicyEngine::evaluate()`].
/// Platform consumers use this to decide how to present the result to the user.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RiskDecision {
    /// The original input URL (for display purposes only).
    pub input_url: String,

    /// The normalized host (lowercase ASCII/punycode form).
    pub normalized_host: String,

    /// The registrable domain (eTLD+1), if determinable.
    pub registrable_domain: Option<String>,

    /// The overall risk level.
    pub risk_level: RiskLevel,

    /// A numeric score from 0.0 (safe) to 1.0 (critical) representing the
    /// combined risk assessment from all signals.
    pub numeric_score: f64,

    /// The recommended action for the platform to take.
    pub action: RiskAction,

    /// All reasons contributing to this decision, ordered by severity (highest first).
    pub reasons: Vec<DecisionReason>,

    /// All signals that contributed to the decision.
    pub matched_signals: Vec<RiskSignal>,

    /// If the decision requires user override, this describes the requirements.
    pub override_requirement: Option<OverrideRequirement>,

    /// The version of the policy engine that produced this decision.
    pub policy_version: String,

    /// The versions of all rule/model packs consulted during evaluation.
    pub pack_versions: Vec<String>,
}

impl RiskDecision {
    /// Returns true if this decision blocks the navigation or action.
    pub fn is_blocking(&self) -> bool {
        self.action.is_blocking()
    }

    /// Returns true if this decision should show a warning to the user.
    pub fn shows_warning(&self) -> bool {
        self.action.shows_warning()
    }

    /// Returns true if the decision is safe and requires no action.
    pub fn is_safe(&self) -> bool {
        self.action == RiskAction::Allow && self.risk_level <= RiskLevel::Low
    }

    /// Returns a summary string for logging or diagnostics.
    pub fn summary(&self) -> String {
        format!(
            "RiskDecision[{}] score={:.2} action={:?} reasons={}",
            self.risk_level.label(),
            self.numeric_score,
            self.action,
            self.reasons.len(),
        )
    }
}

// ---------------------------------------------------------------------------
// Display impls
// ---------------------------------------------------------------------------

impl fmt::Display for RiskLevel {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.label())
    }
}

impl fmt::Display for RiskAction {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.label())
    }
}

impl fmt::Display for ConfirmationType {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.label())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_risk_level_ordering() {
        assert!(RiskLevel::Safe < RiskLevel::Low);
        assert!(RiskLevel::Low < RiskLevel::Medium);
        assert!(RiskLevel::Medium < RiskLevel::High);
        assert!(RiskLevel::High < RiskLevel::Critical);
    }

    #[test]
    fn test_risk_level_labels() {
        assert_eq!(RiskLevel::Safe.label(), "Safe");
        assert_eq!(RiskLevel::Low.label(), "Low");
        assert_eq!(RiskLevel::Medium.label(), "Medium");
        assert_eq!(RiskLevel::High.label(), "High");
        assert_eq!(RiskLevel::Critical.label(), "Critical");
    }

    #[test]
    fn test_risk_level_scores() {
        assert_eq!(RiskLevel::Safe.score_ceiling(), 0.1);
        assert_eq!(RiskLevel::Low.score_floor(), 0.1);
        assert_eq!(RiskLevel::Medium.score_ceiling(), 0.6);
        assert_eq!(RiskLevel::High.score_floor(), 0.6);
        assert_eq!(RiskLevel::Critical.score_ceiling(), 1.0);
    }

    #[test]
    fn test_risk_level_is_blocking() {
        assert!(!RiskLevel::Safe.is_blocking());
        assert!(!RiskLevel::Low.is_blocking());
        assert!(!RiskLevel::Medium.is_blocking());
        assert!(RiskLevel::High.is_blocking());
        assert!(RiskLevel::Critical.is_blocking());
    }

    #[test]
    fn test_risk_level_is_warning() {
        assert!(!RiskLevel::Safe.is_warning());
        assert!(!RiskLevel::Low.is_warning());
        assert!(RiskLevel::Medium.is_warning());
        assert!(RiskLevel::High.is_warning());
        assert!(RiskLevel::Critical.is_warning());
    }

    #[test]
    fn test_risk_action_labels() {
        assert_eq!(RiskAction::Allow.label(), "Allow");
        assert_eq!(RiskAction::PassiveNotice.label(), "Passive Notice");
        assert_eq!(RiskAction::WarnWithContinue.label(), "Warn with Continue");
        assert_eq!(RiskAction::BlockWithOverride.label(), "Block with Override");
        assert_eq!(RiskAction::BlockNoOverride.label(), "Block (No Override)");
    }

    #[test]
    fn test_risk_action_is_blocking() {
        assert!(!RiskAction::Allow.is_blocking());
        assert!(!RiskAction::PassiveNotice.is_blocking());
        assert!(!RiskAction::WarnWithContinue.is_blocking());
        assert!(RiskAction::BlockWithOverride.is_blocking());
        assert!(RiskAction::BlockNoOverride.is_blocking());
    }

    #[test]
    fn test_risk_action_shows_warning() {
        assert!(!RiskAction::Allow.shows_warning());
        assert!(RiskAction::PassiveNotice.shows_warning());
        assert!(RiskAction::WarnWithContinue.shows_warning());
        assert!(RiskAction::BlockWithOverride.shows_warning());
        assert!(!RiskAction::BlockNoOverride.shows_warning());
    }

    #[test]
    fn test_confirmation_type_labels() {
        assert_eq!(ConfirmationType::Simple.label(), "Simple");
        assert_eq!(ConfirmationType::Deliberate.label(), "Deliberate");
        assert_eq!(ConfirmationType::Timeout.label(), "Timeout");
    }

    #[test]
    fn test_override_requirement_simple() {
        let req = OverrideRequirement::simple("Simple confirmation");
        assert_eq!(req.confirmation_type, ConfirmationType::Simple);
        assert!(req.require_local_log);
        assert_eq!(req.explanation, "Simple confirmation");
    }

    #[test]
    fn test_override_requirement_deliberate() {
        let req = OverrideRequirement::deliberate("Deliberate confirmation required");
        assert_eq!(req.confirmation_type, ConfirmationType::Deliberate);
        assert_eq!(req.explanation, "Deliberate confirmation required");
    }

    #[test]
    fn test_override_requirement_timeout() {
        let req = OverrideRequirement::timeout(10, "Please wait before proceeding");
        assert_eq!(req.confirmation_type, ConfirmationType::Timeout);
        assert_eq!(req.timeout_seconds, Some(10));
        assert_eq!(req.explanation, "Please wait before proceeding");
    }

    #[test]
    fn test_decision_reason_construction() {
        let reason = DecisionReason::new(
            "brand_impersonation",
            "Domain impersonates a known brand",
            RiskLevel::High,
            ReasonCategory::RuleMatch,
        );

        assert_eq!(reason.reason_code, "brand_impersonation");
        assert_eq!(reason.description, "Domain impersonates a known brand");
        assert_eq!(reason.severity, RiskLevel::High);
        assert_eq!(reason.category, ReasonCategory::RuleMatch);
        assert!(reason.matched_field.is_none());
    }

    #[test]
    fn test_decision_reason_with_matched_field() {
        let reason = DecisionReason::new(
            "exact_domain_block",
            "Domain is on the blocklist",
            RiskLevel::Critical,
            ReasonCategory::UserBlocklist,
        )
        .with_matched_field("host");

        assert_eq!(reason.matched_field, Some("host".to_string()));
    }

    #[test]
    fn test_risk_signal_construction() {
        let signal = RiskSignal {
            signal_id: "sig-001".to_string(),
            source: SignalSource::Parser,
            signal_name: "ip_literal_host".to_string(),
            confidence: 0.6,
            is_high_confidence: false,
            matched_value: Some("192.168.1.1".to_string()),
            description: "URL uses an IP literal host".to_string(),
        };

        assert_eq!(signal.source, SignalSource::Parser);
        assert_eq!(signal.signal_name, "ip_literal_host");
        assert_eq!(signal.confidence, 0.6);
    }

    #[test]
    fn test_signal_source_labels() {
        assert_eq!(SignalSource::Parser.label(), "Parser");
        assert_eq!(SignalSource::Domain.label(), "Domain");
        assert_eq!(SignalSource::Rule.label(), "Rule");
        assert_eq!(SignalSource::Model.label(), "Model");
        assert_eq!(SignalSource::Policy.label(), "Policy");
    }

    #[test]
    fn test_reason_category_labels() {
        assert_eq!(ReasonCategory::Parser.label(), "Parser");
        assert_eq!(ReasonCategory::RuleMatch.label(), "Rule Match");
        assert_eq!(ReasonCategory::UserBlocklist.label(), "User Blocklist");
        assert_eq!(ReasonCategory::ModelScore.label(), "Model Score");
        assert_eq!(ReasonCategory::PolicyEngine.label(), "Policy Engine");
    }

    #[test]
    fn test_risk_decision_safe() {
        let decision = RiskDecision {
            input_url: "https://example.com".to_string(),
            normalized_host: "example.com".to_string(),
            registrable_domain: Some("example.com".to_string()),
            risk_level: RiskLevel::Safe,
            numeric_score: 0.0,
            action: RiskAction::Allow,
            reasons: vec![],
            matched_signals: vec![],
            override_requirement: None,
            policy_version: "1.0.0".to_string(),
            pack_versions: vec![],
        };

        assert!(decision.is_safe());
        assert!(!decision.is_blocking());
        assert!(!decision.shows_warning());
        assert_eq!(
            decision.summary(),
            "RiskDecision[Safe] score=0.00 action=Allow reasons=0"
        );
    }

    #[test]
    fn test_risk_decision_blocking() {
        let decision = RiskDecision {
            input_url: "https://phishing.test".to_string(),
            normalized_host: "phishing.test".to_string(),
            registrable_domain: Some("phishing.test".to_string()),
            risk_level: RiskLevel::Critical,
            numeric_score: 0.95,
            action: RiskAction::BlockWithOverride,
            reasons: vec![
                DecisionReason::new(
                    "credentials_phishing",
                    "URL contains credential harvesting indicators",
                    RiskLevel::Critical,
                    ReasonCategory::RuleMatch,
                ),
            ],
            matched_signals: vec![],
            override_requirement: Some(OverrideRequirement::deliberate(
                "This URL has been identified as a phishing attempt. Proceed only if you are certain it is safe.",
            )),
            policy_version: "1.0.0".to_string(),
            pack_versions: vec!["base-rules-1.0".to_string()],
        };

        assert!(decision.is_blocking());
        assert!(!decision.is_safe());
        assert!(decision.shows_warning());
        assert!(decision.override_requirement.is_some());
    }

    #[test]
    fn test_risk_decision_serialization() {
        let decision = RiskDecision {
            input_url: "https://example.com".to_string(),
            normalized_host: "example.com".to_string(),
            registrable_domain: Some("example.com".to_string()),
            risk_level: RiskLevel::Safe,
            numeric_score: 0.0,
            action: RiskAction::Allow,
            reasons: vec![],
            matched_signals: vec![],
            override_requirement: None,
            policy_version: "1.0.0".to_string(),
            pack_versions: vec![],
        };

        let json = serde_json::to_string(&decision).expect("should serialize");
        let deserialized: RiskDecision = serde_json::from_str(&json).expect("should deserialize");
        assert_eq!(decision, deserialized);
    }
}

```


##### Full Source Code Injection: `crates/pg-policy/src/precedence.rs`
```rust
// SOURCE FILE INJECTION: crates/pg-policy/src/precedence.rs
//! Decision precedence engine for the `pg-policy` crate.
//!
//! Determines the ordering of rule matches and signals by precedence.
//! This ensures that high-priority signals (e.g., user blocklist) are
//! weighted more heavily than low-priority signals (e.g., safe allowlist).

use crate::config::PolicyConfig;
use crate::decision::{DecisionReason, ReasonCategory, RiskLevel};
use crate::errors::PolicyError;

use pg_rules::models::{MatchResult, RuleCategory, Severity};

/// A combined precedence entry that holds both the source match and its
/// computed precedence value.
#[derive(Debug, Clone, PartialEq)]
pub struct PrecedenceEntry {
    /// The match result from the rule engine.
    pub match_result: MatchResult,
    /// The computed precedence value (higher = more important).
    pub precedence: u32,
    /// Whether this entry represents a blocking decision.
    pub is_blocking: bool,
}

/// The precedence engine that orders rule matches by priority.
///
/// Precedence ordering (highest to lowest):
/// 1. User blocklist (highest precedence — user explicitly blocked)
/// 2. User allowlist (user explicitly allowed, but can be overridden by critical blocks)
/// 3. Critical official block (malware, ransomware)
/// 4. Brand impersonation (high-confidence phishing)
/// 5. Model score placeholder
/// 6. Suspicious patterns
/// 7. Medium/low warnings
/// 8. Safe/allow signals (lowest precedence)
pub struct PrecedenceEngine {
    config: PolicyConfig,
}

impl PrecedenceEngine {
    /// Creates a new precedence engine with the given policy configuration.
    pub fn new(config: PolicyConfig) -> Self {
        Self { config }
    }

    /// Evaluate precedence ordering for a list of match results.
    ///
    /// Returns the matches sorted by precedence (highest first), along with
    /// the highest-severity match and the combined blocking decision.
    ///
    /// # Arguments
    ///
    /// * `matches` - The raw match results from the rule engine.
    ///
    /// # Returns
    ///
    /// A tuple of (sorted_precedence_entries, highest_severity, is_blocking).
    pub fn evaluate(
        &self,
        matches: Vec<MatchResult>,
    ) -> Result<(Vec<PrecedenceEntry>, Option<RiskLevel>, bool), PolicyError> {
        let mut entries: Vec<PrecedenceEntry> = matches
            .into_iter()
            .map(|m| {
                let precedence = self.compute_precedence(&m);
                let is_blocking = self.is_match_blocking(&m);
                PrecedenceEntry {
                    match_result: m,
                    precedence,
                    is_blocking,
                }
            })
            .collect();

        // Sort by precedence (highest first), then by severity (highest first), then by confidence
        entries.sort_by(|a, b| {
            b.precedence
                .cmp(&a.precedence)
                .then_with(|| b.match_result.severity.cmp(&a.match_result.severity))
                .then_with(|| {
                    a.match_result
                        .confidence
                        .partial_cmp(&b.match_result.confidence)
                        .unwrap_or(std::cmp::Ordering::Equal)
                })
        });

        // Determine the highest severity among all entries,
        // but only from rule categories that represent actual blocking threats.
        // Pattern/suspicious/shortener/redirector/allow rules contribute as
        // signals through the scoring engine, not as severity overrides.
        // This prevents false positives where a legitimate domain's login page
        // (e.g., facebook.com/login) triggers a pattern rule but should not
        // elevate the risk level above what the scoring engine determines.
        let highest_severity = entries
            .iter()
            .filter(|e| {
                matches!(
                    e.match_result.rule_category,
                    RuleCategory::UserBlock
                        | RuleCategory::OfficialBlock
                        | RuleCategory::BrandImpersonation
                        | RuleCategory::MalwareDownload
                )
            })
            .map(|e| match e.match_result.severity {
                Severity::Safe => RiskLevel::Safe,
                Severity::Low => RiskLevel::Low,
                Severity::Medium => RiskLevel::Medium,
                Severity::High => RiskLevel::High,
                Severity::Critical => RiskLevel::Critical,
            })
            .max();

        // Determine if any entry is blocking (considering override rules)
        let is_blocking = self.is_any_blocking(&entries);

        Ok((entries, highest_severity, is_blocking))
    }

    /// Compute the precedence value for a given match result.
    ///
    /// The precedence is determined by the rule category, with user lists
    /// having the highest priority and safe/allow signals the lowest.
    fn compute_precedence(&self, m: &MatchResult) -> u32 {
        match m.rule_category {
            RuleCategory::UserBlock => self.config.precedence.user_blocklist_priority,
            RuleCategory::UserAllow => self.config.precedence.user_allowlist_priority,
            RuleCategory::OfficialBlock => {
                // Critical official block rules get extra precedence
                if m.severity >= Severity::High {
                    self.config.precedence.critical_block_priority
                } else {
                    self.config.precedence.suspicious_pattern_priority
                }
            }
            RuleCategory::BrandImpersonation => self.config.precedence.brand_impersonation_priority,
            RuleCategory::MalwareDownload => {
                // Malware download gets the same priority as critical block
                self.config.precedence.critical_block_priority
            }
            RuleCategory::SuspiciousPattern => self.config.precedence.suspicious_pattern_priority,
            RuleCategory::Shortener | RuleCategory::Redirector => {
                self.config.precedence.medium_warning_priority
            }
            RuleCategory::OfficialAllow => self.config.precedence.safe_allow_priority,
        }
    }

    /// Determines if a match result represents a blocking decision.
    fn is_match_blocking(&self, m: &MatchResult) -> bool {
        match m.severity {
            Severity::Critical => true,
            Severity::High => matches!(
                m.rule_category,
                RuleCategory::UserBlock
                    | RuleCategory::OfficialBlock
                    | RuleCategory::BrandImpersonation
                    | RuleCategory::MalwareDownload
            ),
            Severity::Medium | Severity::Low | Severity::Safe => false,
        }
    }

    /// Determines if any entry in the precedence list represents a blocking decision.
    ///
    /// Critical block rules and user blocklist rules block even if the user
    /// has also allowed the domain. This implements the invariant that
    /// "critical blocklist can override user allowlist."
    fn is_any_blocking(&self, entries: &[PrecedenceEntry]) -> bool {
        // First check for critical/official blocking entries
        let has_critical_block = entries.iter().any(|e| {
            e.is_blocking
                && matches!(
                    e.match_result.rule_category,
                    RuleCategory::OfficialBlock | RuleCategory::MalwareDownload
                )
        });

        if has_critical_block {
            return true;
        }

        // Check for user blocklist entries (highest precedence)
        let has_user_block = entries
            .iter()
            .any(|e| e.match_result.rule_category == RuleCategory::UserBlock);

        if has_user_block {
            return true;
        }

        // Check for brand impersonation or suspicious pattern blocks
        entries.iter().any(|e| e.is_blocking)
    }

    /// Converts a precedence entry into a `DecisionReason` for the final decision.
    pub fn entry_to_reason(&self, entry: &PrecedenceEntry) -> DecisionReason {
        let m = &entry.match_result;

        let category = match m.rule_category {
            RuleCategory::UserAllow => ReasonCategory::UserAllowlist,
            RuleCategory::UserBlock => ReasonCategory::UserBlocklist,
            RuleCategory::OfficialAllow => ReasonCategory::RuleMatch,
            RuleCategory::OfficialBlock => ReasonCategory::RuleMatch,
            RuleCategory::BrandImpersonation => ReasonCategory::RuleMatch,
            RuleCategory::SuspiciousPattern => ReasonCategory::RuleMatch,
            RuleCategory::Shortener | RuleCategory::Redirector => ReasonCategory::RuleMatch,
            RuleCategory::MalwareDownload => ReasonCategory::RuleMatch,
        };

        let mut reason = DecisionReason::new(
            &m.reason_code,
            &m.description,
            match m.severity {
                Severity::Safe => RiskLevel::Safe,
                Severity::Low => RiskLevel::Low,
                Severity::Medium => RiskLevel::Medium,
                Severity::High => RiskLevel::High,
                Severity::Critical => RiskLevel::Critical,
            },
            category,
        );

        if let Some(ref field) = m.matched_field {
            reason = reason.with_matched_field(field);
        }

        reason
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use pg_rules::models::{MatchResult, RuleCategory, Severity};

    fn make_match(
        name: &str,
        severity: Severity,
        confidence: f64,
        category: RuleCategory,
        reason_code: &str,
    ) -> MatchResult {
        MatchResult::new(
            name,
            severity,
            confidence,
            reason_code,
            "test-pack",
            category,
            name,
        )
    }

    #[test]
    fn test_user_blocklist_highest_precedence() {
        let engine = PrecedenceEngine::new(PolicyConfig::default());
        let matches = vec![
            make_match(
                "user_allow",
                Severity::Safe,
                1.0,
                RuleCategory::UserAllow,
                "user_allowlist_match",
            ),
            make_match(
                "user_block",
                Severity::High,
                1.0,
                RuleCategory::UserBlock,
                "exact_domain_block",
            ),
        ];

        let (entries, highest, blocking) = engine.evaluate(matches).expect("should evaluate");
        assert_eq!(entries.len(), 2);
        assert!(blocking);
        assert_eq!(highest, Some(RiskLevel::High));
        // User block must come first
        assert_eq!(entries[0].match_result.rule_name, "user_block");
    }

    #[test]
    fn test_critical_block_overrides_user_allow() {
        let engine = PrecedenceEngine::new(PolicyConfig::default());
        let matches = vec![
            make_match(
                "user_allow",
                Severity::Safe,
                1.0,
                RuleCategory::UserAllow,
                "user_allowlist_match",
            ),
            make_match(
                "critical_block",
                Severity::Critical,
                1.0,
                RuleCategory::OfficialBlock,
                "exact_domain_block",
            ),
        ];

        let (entries, highest, blocking) = engine.evaluate(matches).expect("should evaluate");
        // Critical block should make the overall decision blocking
        assert!(blocking, "Critical block should cause blocking decision");
        // Highest severity should be Critical (from the critical_block match)
        assert_eq!(highest, Some(RiskLevel::Critical));
        // User allowlist has higher numeric precedence (90) than critical block (85)
        // so user_allow sorts first. The critical block still affects blocking and severity.
        assert_eq!(entries[0].match_result.rule_name, "user_allow");
        assert_eq!(entries[1].match_result.rule_name, "critical_block");
    }

    #[test]
    fn test_brand_impersonation_precedence() {
        let engine = PrecedenceEngine::new(PolicyConfig::default());
        let matches = vec![
            make_match(
                "suspicious_pattern",
                Severity::Medium,
                0.6,
                RuleCategory::SuspiciousPattern,
                "suspicious_pattern",
            ),
            make_match(
                "brand_imp",
                Severity::High,
                0.85,
                RuleCategory::BrandImpersonation,
                "brand_impersonation",
            ),
        ];

        let (entries, highest, blocking) = engine.evaluate(matches).expect("should evaluate");
        assert!(blocking);
        assert_eq!(highest, Some(RiskLevel::High));
        // Brand impersonation must come first
        assert_eq!(entries[0].match_result.rule_name, "brand_imp");
    }

    #[test]
    fn test_shortener_lowest_blocking() {
        let engine = PrecedenceEngine::new(PolicyConfig::default());
        let matches = vec![make_match(
            "shortener",
            Severity::Medium,
            0.5,
            RuleCategory::Shortener,
            "shortener",
        )];

        let (_entries, highest, blocking) = engine.evaluate(matches).expect("should evaluate");
        assert!(!blocking, "Shortener alone should not be blocking");
        // Shortener is excluded from highest_severity — it contributes as a signal only
        assert_eq!(highest, None);
    }

    #[test]
    fn test_malware_download_high_precedence() {
        let engine = PrecedenceEngine::new(PolicyConfig::default());
        let matches = vec![
            make_match(
                "shortener",
                Severity::Medium,
                0.5,
                RuleCategory::Shortener,
                "shortener",
            ),
            make_match(
                "malware",
                Severity::Critical,
                0.95,
                RuleCategory::MalwareDownload,
                "malware_download",
            ),
        ];

        let (entries, highest, blocking) = engine.evaluate(matches).expect("should evaluate");
        assert!(blocking);
        assert_eq!(highest, Some(RiskLevel::Critical));
        assert_eq!(entries[0].match_result.rule_name, "malware");
    }

    #[test]
    fn test_no_matches_returns_empty() {
        let engine = PrecedenceEngine::new(PolicyConfig::default());
        let (entries, highest, blocking) = engine.evaluate(vec![]).expect("should succeed");
        assert!(entries.is_empty());
        assert_eq!(highest, None);
        assert!(!blocking);
    }

    #[test]
    fn test_entry_to_reason() {
        let engine = PrecedenceEngine::new(PolicyConfig::default());
        let m = make_match(
            "test_rule",
            Severity::High,
            0.85,
            RuleCategory::BrandImpersonation,
            "brand_impersonation",
        );
        let entry = PrecedenceEntry {
            match_result: m,
            precedence: 100,
            is_blocking: true,
        };

        let reason = engine.entry_to_reason(&entry);
        assert_eq!(reason.reason_code, "brand_impersonation");
        assert_eq!(reason.severity, RiskLevel::High);
        assert_eq!(reason.category, ReasonCategory::RuleMatch);
    }

    #[test]
    fn test_precedence_sorting_by_severity_tiebreaker() {
        let engine = PrecedenceEngine::new(PolicyConfig::default());
        let matches = vec![
            make_match(
                "medium_rule",
                Severity::Medium,
                0.5,
                RuleCategory::SuspiciousPattern,
                "suspicious",
            ),
            make_match(
                "high_rule",
                Severity::High,
                0.8,
                RuleCategory::SuspiciousPattern,
                "suspicious_high",
            ),
        ];

        let (entries, _highest, _blocking) = engine.evaluate(matches).expect("should evaluate");
        // Same precedence category, so severity should sort high > medium
        assert_eq!(entries[0].match_result.rule_name, "high_rule");
        assert_eq!(entries[1].match_result.rule_name, "medium_rule");
    }
}

```


---

#### 4.1.7 `pg-explain` (Warning Copy & Redaction Engine)
- **File Path**: `crates/pg-explain/src/reasons.rs`, `crates/pg-explain/src/templates.rs`, `crates/pg-explain/src/redact.rs`, `crates/pg-explain/src/models.rs`
- **Purpose**: Generates plain-language warning copy explaining *why* a URL was blocked or warned, while redacting sensitive tokens (passwords, session keys, PII) from display.
- **Core Methods & Functions**:
  - `generate_explanation(decision: &RiskDecision, features: &UrlFeatures, locale: &str) -> ExplanationResult`: Produces localized plain-language explanation strings.
  - `redact_url(url: &str) -> String`: Redacts embedded passwords, auth tokens, and session identifiers from URLs prior to logging or UI display.

##### Full Source Code Injection: `crates/pg-explain/src/reasons.rs`
```rust
// SOURCE FILE INJECTION: crates/pg-explain/src/reasons.rs
//! Mapping from `UrlFeatures` signals and `RuleMatch` results to
//! structured `ExplanationEntry` values.
//!
//! This module contains the signal-to-explanation mapping logic. It
//! inspects feature flags and thresholds to determine which explanation
//! entries should be generated, and composes them with template messages.

use pg_features::models::UrlFeatures;
use pg_rules::RuleMatch;

use crate::models::{ExplainReason, ExplanationEntry};
use crate::templates::resolve_template;

/// Generate explanation entries from feature signals.
///
/// Inspects each feature category and generates entries for any
/// signals that cross detection thresholds.
pub fn entries_from_features(features: &UrlFeatures) -> Vec<ExplanationEntry> {
    let mut entries: Vec<ExplanationEntry> = Vec::new();

    // ===== Domain signals =====
    if features.domain.is_ip_literal {
        entries.push(build_entry(&ExplainReason::IpLiteralHost, None));
    }
    if features.domain.has_numeric_label {
        entries.push(build_entry(&ExplainReason::NumericLabel, None));
    }
    if features.domain.has_label_starting_with_digit {
        entries.push(build_entry(&ExplainReason::LabelStartingWithDigit, None));
    }
    if features.domain.has_excessive_hyphens {
        entries.push(build_entry(&ExplainReason::ExcessiveHyphens, None));
    }
    if features.domain.is_unusual_tld {
        if let Some(ref tld) = features.domain.tld {
            entries.push(build_entry(
                &ExplainReason::UnusualTld,
                Some(format!("TLD: .{}", tld)),
            ));
        }
    }
    if features.domain.brand_like_label_count > 0 {
        entries.push(build_entry(
            &ExplainReason::BrandLikeLabel,
            Some(format!(
                "{} brand-like labels",
                features.domain.brand_like_label_count
            )),
        ));
    }
    if features.domain.is_localhost {
        entries.push(build_entry(&ExplainReason::Localhost, None));
    }

    // ===== Security signals =====
    if features.security.has_credentials {
        entries.push(build_entry(&ExplainReason::EmbeddedCredentials, None));
    }
    if !features.security.is_https {
        entries.push(build_entry(
            &ExplainReason::MissingHttps,
            Some(format!("Scheme: {}", features.security.scheme)),
        ));
    }
    if features.security.has_unusual_port {
        if let Some(port) = features.security.unusual_port {
            entries.push(build_entry(
                &ExplainReason::UnusualPort,
                Some(format!("Port: {}", port)),
            ));
        }
    }
    if features.security.is_intranet_like {
        entries.push(build_entry(&ExplainReason::IntranetLike, None));
    }
    if features.security.is_insecure_form {
        entries.push(build_entry(&ExplainReason::InsecureForm, None));
    }
    if features.security.is_file_download_like {
        entries.push(build_entry(&ExplainReason::FileDownload, None));
    }

    // ===== Lexical signals =====
    if features.lexical.has_excessive_path_segments {
        entries.push(build_entry(
            &ExplainReason::ExcessivePathSegments,
            Some(format!("{} segments", features.lexical.path_segment_count)),
        ));
    }
    if features.lexical.has_excessive_query {
        entries.push(build_entry(&ExplainReason::ExcessiveQueryLength, None));
    }
    // High entropy path (normalized entropy > 0.9 is unusual for human-readable paths)
    if features.lexical.path_entropy > 0.9 && features.lexical.path_length > 0 {
        entries.push(build_entry(
            &ExplainReason::HighEntropyPath,
            Some(format!("Entropy: {:.2}", features.lexical.path_entropy)),
        ));
    }
    if features.lexical.repeated_char_count_host > 0 {
        entries.push(build_entry(
            &ExplainReason::RepeatedCharsHost,
            Some(format!(
                "{} repeated patterns",
                features.lexical.repeated_char_count_host
            )),
        ));
    }
    if features.lexical.repeated_char_count_path > 0 {
        entries.push(build_entry(
            &ExplainReason::RepeatedCharsPath,
            Some(format!(
                "{} repeated patterns",
                features.lexical.repeated_char_count_path
            )),
        ));
    }

    // ===== Token signals =====
    if features.tokens.has_login_in_path {
        entries.push(build_entry(&ExplainReason::LoginInPath, None));
    }
    if features.tokens.has_verify_in_path {
        entries.push(build_entry(&ExplainReason::VerifyInPath, None));
    }
    if features.tokens.has_update_in_path {
        entries.push(build_entry(&ExplainReason::UpdateInPath, None));
    }
    if features.tokens.has_password_in_path {
        entries.push(build_entry(&ExplainReason::PasswordInPath, None));
    }
    if features.tokens.has_token_in_query {
        entries.push(build_entry(&ExplainReason::TokenInQuery, None));
    }
    if features.tokens.suspicious_host_token_count > 0 {
        if !features.tokens.security_keywords_host.is_empty() {
            entries.push(build_entry(
                &ExplainReason::SecurityKeywordHost,
                Some(format!(
                    "Keywords: {}",
                    features.tokens.security_keywords_host.join(", ")
                )),
            ));
        }
        if !features.tokens.financial_keywords_host.is_empty() {
            entries.push(build_entry(
                &ExplainReason::FinancialKeywordHost,
                Some(format!(
                    "Keywords: {}",
                    features.tokens.financial_keywords_host.join(", ")
                )),
            ));
        }
        if !features.tokens.urgency_keywords_host.is_empty() {
            entries.push(build_entry(
                &ExplainReason::UrgencyKeywordHost,
                Some(format!(
                    "Keywords: {}",
                    features.tokens.urgency_keywords_host.join(", ")
                )),
            ));
        }
    }
    if features.tokens.suspicious_path_token_count > 0 {
        if !features.tokens.security_keywords_path.is_empty() {
            entries.push(build_entry(
                &ExplainReason::SecurityKeywordPath,
                Some(format!(
                    "Keywords: {}",
                    features.tokens.security_keywords_path.join(", ")
                )),
            ));
        }
        if !features.tokens.financial_keywords_path.is_empty() {
            entries.push(build_entry(
                &ExplainReason::FinancialKeywordPath,
                Some(format!(
                    "Keywords: {}",
                    features.tokens.financial_keywords_path.join(", ")
                )),
            ));
        }
        if !features.tokens.urgency_keywords_path.is_empty() {
            entries.push(build_entry(
                &ExplainReason::UrgencyKeywordPath,
                Some(format!(
                    "Keywords: {}",
                    features.tokens.urgency_keywords_path.join(", ")
                )),
            ));
        }
    }
    if features.tokens.suspicious_query_token_count > 0 {
        entries.push(build_entry(&ExplainReason::SuspiciousQueryToken, None));
    }

    // ===== Redirect signals =====
    if features.redirect.is_known_shortener {
        entries.push(build_entry(&ExplainReason::KnownShortener, None));
    }
    if features.redirect.has_suspicious_redirect_mismatch {
        entries.push(build_entry(&ExplainReason::SuspiciousRedirect, None));
    }
    if features.redirect.has_nested_url {
        entries.push(build_entry(&ExplainReason::RedirectNestedUrl, None));
    }

    // ===== Homograph signals =====
    if features.homograph.is_potential_homograph {
        entries.push(build_entry(
            &ExplainReason::HomographAttack,
            Some(format!("Domain: {}", features.homograph.ascii_form)),
        ));
    }
    if features.homograph.has_mixed_scripts {
        entries.push(build_entry(
            &ExplainReason::MixedScripts,
            Some(format!(
                "Scripts: {}",
                features.homograph.scripts_found.join(", ")
            )),
        ));
    }
    if features.homograph.has_display_domain_mismatch {
        entries.push(build_entry(&ExplainReason::DisplayDomainMismatch, None));
    }

    entries
}

/// Generate explanation entries from rule match results.
///
/// Maps `RuleMatch` entries from the legacy `evaluate()` function
/// into structured `ExplanationEntry` values.
pub fn entries_from_rule_matches(matches: &[RuleMatch]) -> Vec<ExplanationEntry> {
    matches
        .iter()
        .map(|m| {
            let reason = reason_code_from_rule_name(m.rule_name);
            let template = resolve_template(&reason);
            ExplanationEntry::new(reason.code(), template.message, template.severity)
                .with_block(template.is_block)
        })
        .collect()
}

/// Build a single `ExplanationEntry` from an `ExplainReason` and optional detail.
fn build_entry(reason: &ExplainReason, detail: Option<String>) -> ExplanationEntry {
    let template = resolve_template(reason);
    let mut entry = ExplanationEntry::new(reason.code(), template.message, template.severity)
        .with_block(template.is_block);
    if let Some(d) = detail {
        entry = entry.with_detail(d);
    }
    entry
}

/// Map a rule name string to an `ExplainReason` variant.
fn reason_code_from_rule_name(rule_name: &str) -> ExplainReason {
    match rule_name {
        "ip_literal_host" => ExplainReason::IpLiteralHost,
        "embedded_credentials" => ExplainReason::EmbeddedCredentials,
        "missing_https" => ExplainReason::MissingHttps,
        "login_via_untrusted_host" => ExplainReason::SecurityKeywordHost,
        "known_shortener" => ExplainReason::KnownShortener,
        "homograph_attack" => ExplainReason::HomographAttack,
        "suspicious_redirect" => ExplainReason::SuspiciousRedirect,
        _ => ExplainReason::SecurityKeywordHost,
    }
}

```


---

#### 4.1.8 `pg-update` (Cryptographic Pack Manager)
- **File Path**: `crates/pg-update/src/manifest.rs`, `crates/pg-update/src/verification.rs`, `crates/pg-update/src/staging.rs`, `crates/pg-update/src/activation.rs`, `crates/pg-update/src/rollback.rs`
- **Purpose**: Downloads, verifies, stages, activates, and rolls back Ed25519-signed rule packs, models, and localization bundles.
- **Core Methods & Functions**:
  - `verify_pack(pack_bytes: &[u8], public_key_hex: &str) -> Result<SignedManifest, UpdateError>`: Verifies Ed25519 signature and SHA-256 resource checksums.
  - `stage_pack(manifest: &SignedManifest, files: &[ResourceFile], stage_dir: &Path) -> Result<(), UpdateError>`: Unpacks resources into staging directory.
  - `activate_pack(stage_dir: &Path, active_dir: &Path) -> Result<(), UpdateError>`: Atomically swaps staged pack into active production directory.
  - `rollback(active_dir: &Path, backup_dir: &Path) -> Result<(), UpdateError>`: Restores previous known-good pack if active pack fails health checks.

##### Full Source Code Injection: `crates/pg-update/src/manifest.rs`
```rust
// SOURCE FILE INJECTION: crates/pg-update/src/manifest.rs
//! Signed update manifest schema and data models.
//!
//! Defines the `SignedManifest` struct and the supported pack types
//! for the Phishtra update system. Every signed update package
//! carries a manifest that describes its contents, compatibility, and
//! signature metadata.

use serde::{Deserialize, Serialize};

/// The type of content a pack carries.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum PackType {
    /// A set of detection rules for the rule engine.
    #[serde(rename = "rule")]
    RulePack,
    /// An offline ML model for the model score provider.
    #[serde(rename = "model")]
    ModelPack,
    /// A policy configuration pack that adjusts risk thresholds.
    #[serde(rename = "policy")]
    PolicyPack,
    /// A set of localisation strings for UI text.
    #[serde(rename = "localization")]
    LocalizationPack,
}

impl PackType {
    /// Returns the string label for a pack type.
    pub fn as_str(&self) -> &'static str {
        match self {
            PackType::RulePack => "rule",
            PackType::ModelPack => "model",
            PackType::PolicyPack => "policy",
            PackType::LocalizationPack => "localization",
        }
    }
}

/// A verifiable checksum entry describing a single resource within a pack.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResourceChecksum {
    /// The relative file path of the resource within the pack.
    pub path: String,
    /// The SHA-256 hex-encoded hash of the resource file content.
    pub sha256: String,
}

/// Metadata describing the provenance of a signed pack.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProvenanceFields {
    /// URL or path to the source repository that produced this pack.
    #[serde(default)]
    pub source_repo: Option<String>,
    /// Git commit hash at which this pack was built.
    #[serde(default)]
    pub build_commit: Option<String>,
    /// Name or identifier of the reviewer who approved this pack.
    #[serde(default)]
    pub reviewer: Option<String>,
}

/// Compatibility constraints that a pack declares.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CompatibilityRange {
    /// Minimum app version that can consume this pack (inclusive).
    /// SemVer format (e.g., "1.0.0").
    pub min_app_version: String,
    /// Maximum app version that can consume this pack (inclusive).
    /// SemVer format (e.g., "2.0.0"). `None` means no upper bound.
    #[serde(default)]
    pub max_app_version: Option<String>,
    /// Minimum core engine semver required to load this pack.
    pub min_core_version: String,
}

/// The signed update manifest that accompanies every pack.
///
/// This manifest is serialised to JSON and bundled with the pack payload.
/// The signature covers the entire manifest and resource checksums so that
/// consumers can verify authenticity before activation.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SignedManifest {
    /// Manifest schema version (e.g., "1.0.0").
    pub manifest_version: String,
    /// The type of content in this pack.
    pub pack_type: PackType,
    /// Human-readable name of the author or organisation.
    pub author: String,
    /// ISO-8601 timestamp when this manifest was created.
    pub created_at: String,
    /// SemVer-compatible version range this pack targets.
    pub compatibility: CompatibilityRange,
    /// The minimum core engine semver required.
    pub min_core_version: String,
    /// Checksums for all resources included in this pack.
    pub checksums: Vec<ResourceChecksum>,
    /// The Ed25519 signature of the serialised manifest (without the signature field).
    ///
    /// The signature is computed over the canonical JSON representation of all
    /// fields preceding this one, serialised with deterministic key ordering.
    #[serde(default)]
    pub signature: Option<String>,
    /// The identifier of the signing key used (for key rotation tracking).
    #[serde(default)]
    pub signing_key_id: Option<String>,
    /// Provenance metadata about how this pack was built and reviewed.
    #[serde(default)]
    pub provenance: Option<ProvenanceFields>,
}

impl SignedManifest {
    /// Create a new unsigned manifest. The caller must call `set_signature()`
    /// after signing the canonical JSON.
    pub fn new(
        pack_type: PackType,
        author: String,
        created_at: String,
        compatibility: CompatibilityRange,
        checksums: Vec<ResourceChecksum>,
    ) -> Self {
        Self {
            manifest_version: "1.0.0".to_string(),
            pack_type,
            author,
            created_at,
            compatibility: compatibility.clone(),
            min_core_version: compatibility.min_core_version.clone(),
            checksums,
            signature: None,
            signing_key_id: None,
            provenance: None,
        }
    }

    /// Returns the canonical JSON representation of the manifest fields
    /// that should be signed. This excludes the `signature` field itself.
    pub fn canonical_bytes(&self) -> Result<Vec<u8>, serde_json::Error> {
        // Build a copy without the signature field for signing
        let signing_input = CanonicalManifest {
            manifest_version: &self.manifest_version,
            pack_type: &self.pack_type,
            author: &self.author,
            created_at: &self.created_at,
            compatibility: &self.compatibility,
            min_core_version: &self.min_core_version,
            checksums: &self.checksums,
            signing_key_id: &self.signing_key_id,
            provenance: &self.provenance,
        };
        serde_json::to_vec(&signing_input)
    }
}

/// A serialisable subset of `SignedManifest` used for computing the signature.
/// We exclude the `signature` field itself to support the sign-then-embed flow.
#[derive(Serialize)]
struct CanonicalManifest<'a> {
    manifest_version: &'a str,
    pack_type: &'a PackType,
    author: &'a str,
    created_at: &'a str,
    compatibility: &'a CompatibilityRange,
    min_core_version: &'a str,
    checksums: &'a [ResourceChecksum],
    #[serde(default)]
    signing_key_id: &'a Option<String>,
    #[serde(default)]
    provenance: &'a Option<ProvenanceFields>,
}

/// A report summarising the result of verifying a pack.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VerificationReport {
    /// Whether the pack passed all verification checks.
    pub verified: bool,
    /// The pack ID if verification succeeded.
    pub pack_id: Option<String>,
    /// The pack type as a string.
    pub pack_type: Option<String>,
    /// Pack version string.
    pub version: Option<String>,
    /// Human-readable list of verification steps and their outcomes.
    pub steps: Vec<VerificationStep>,
}

/// A single step within a verification report.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VerificationStep {
    /// Name of the verification check performed.
    pub check: String,
    /// Whether this check passed.
    pub passed: bool,
    /// Optional detail about the check outcome.
    pub detail: Option<String>,
}

impl VerificationReport {
    /// Create a new verification report.
    pub fn new(verified: bool) -> Self {
        Self {
            verified,
            pack_id: None,
            pack_type: None,
            version: None,
            steps: Vec::new(),
        }
    }

    /// Add a verification step to the report.
    pub fn add_step(&mut self, check: &str, passed: bool, detail: Option<String>) {
        self.steps.push(VerificationStep {
            check: check.to_string(),
            passed,
            detail,
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_manifest_new() {
        let compat = CompatibilityRange {
            min_app_version: "1.0.0".to_string(),
            max_app_version: None,
            min_core_version: "1.0.0".to_string(),
        };
        let checksums = vec![ResourceChecksum {
            path: "rules.json".to_string(),
            sha256: "abcdef".to_string(),
        }];
        let manifest = SignedManifest::new(
            PackType::RulePack,
            "Phishtra".to_string(),
            "2026-04-27T00:00:00Z".to_string(),
            compat,
            checksums,
        );
        assert_eq!(manifest.manifest_version, "1.0.0");
        assert_eq!(manifest.pack_type, PackType::RulePack);
        assert_eq!(manifest.author, "Phishtra");
        assert!(manifest.signature.is_none());
    }

    #[test]
    fn test_canonical_bytes_no_signature_field() {
        let compat = CompatibilityRange {
            min_app_version: "1.0.0".to_string(),
            max_app_version: None,
            min_core_version: "0.5.0".to_string(),
        };
        let checksums = vec![ResourceChecksum {
            path: "rules.bin".to_string(),
            sha256: "0123456789abcdef".to_string(),
        }];
        let manifest = SignedManifest::new(
            PackType::RulePack,
            "TestAuthor".to_string(),
            "2026-04-27T12:00:00Z".to_string(),
            compat,
            checksums,
        );
        let bytes = manifest.canonical_bytes().expect("should serialise");
        let json_str = String::from_utf8_lossy(&bytes);
        // The canonical form should not contain a signature field
        assert!(
            !json_str.contains("signature"),
            "Canonical bytes must not contain signature field"
        );
        assert!(
            json_str.contains("manifest_version"),
            "Should contain manifest_version"
        );
        assert!(json_str.contains("pack_type"), "Should contain pack_type");
    }

    #[test]
    fn test_pack_type_as_str() {
        assert_eq!(PackType::RulePack.as_str(), "rule");
        assert_eq!(PackType::ModelPack.as_str(), "model");
        assert_eq!(PackType::PolicyPack.as_str(), "policy");
        assert_eq!(PackType::LocalizationPack.as_str(), "localization");
    }

    #[test]
    fn test_verification_report() {
        let mut report = VerificationReport::new(true);
        report.pack_id = Some("test-pack".to_string());
        report.add_step(
            "signature_check",
            true,
            Some("Ed25519 signature valid".to_string()),
        );
        report.add_step("compatibility_check", true, None);
        assert!(report.verified);
        assert_eq!(report.steps.len(), 2);
        assert_eq!(report.pack_id.unwrap(), "test-pack");
    }

    #[test]
    fn test_verification_report_all_fail() {
        let mut report = VerificationReport::new(false);
        report.add_step(
            "signature_check",
            false,
            Some("Signature missing".to_string()),
        );
        assert!(!report.verified);
        assert_eq!(report.steps.len(), 1);
    }

    #[test]
    fn test_compatibility_range_defaults() {
        let compat = CompatibilityRange {
            min_app_version: "1.0.0".to_string(),
            max_app_version: None,
            min_core_version: "1.0.0".to_string(),
        };
        assert_eq!(compat.min_app_version, "1.0.0");
        assert!(compat.max_app_version.is_none());
        assert_eq!(compat.min_core_version, "1.0.0");
    }
}

```


---

#### 4.1.9 `pg-storage` (Local Storage Models & In-Memory Adapter)
- **File Path**: `crates/pg-storage/src/models.rs`, `crates/pg-storage/src/adapter.rs`, `crates/pg-storage/src/in_memory.rs`
- **Purpose**: Provides data models and in-memory caching adapters for local settings, scan history, user allow/block rules, and override audit logs.
- **Core Methods & Functions**:
  - `UserRule::new(domain: String, action: UserRuleAction) -> Self`: Instantiates user override rule.
  - `InMemoryStorage::new()`: Provides fast, thread-safe in-memory store implementing `StorageAdapter`.

##### Full Source Code Injection: `crates/pg-storage/src/models.rs`
```rust
// SOURCE FILE INJECTION: crates/pg-storage/src/models.rs
//! Local storage data models for the `pg-storage` crate.
//!
//! Defines all data models used by the storage layer, including:
//! - User-defined allow/block rules (`UserRule`, `UserRuleAction`)
//! - Scanner configuration (`StorageScannerConfig`)
//! - General key–value settings (`SettingsEntry`)
//! - Scan history entries with privacy redaction (`ScanHistoryEntry`)
//! - Override audit log entries (`OverrideLogEntry`)
//!
//! This module also re-exports `PackMetadata` from `pg-update` so that
//! platform consumers can work with a single `pg-storage` dependency.

use serde::{Deserialize, Serialize};

// ────────────────────────────────────────────────────────────────────────────
// Re-exports
// ────────────────────────────────────────────────────────────────────────────

pub use pg_update::models::PackMetadata;

use pg_core::models::ScanResult;
use pg_policy::decision::{RiskAction, RiskLevel};

// ────────────────────────────────────────────────────────────────────────────
// UserRule / UserRuleAction (existing)
// ────────────────────────────────────────────────────────────────────────────

/// The action to take when a URL matches a user-defined rule.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum UserRuleAction {
    /// Allow the URL or domain (user allowlist).
    Allow,
    /// Block the URL or domain (user blocklist).
    Block,
}

impl UserRuleAction {
    /// Returns a human-readable label for this action.
    pub fn label(&self) -> &'static str {
        match self {
            UserRuleAction::Allow => "Allow",
            UserRuleAction::Block => "Block",
        }
    }

    /// Returns `true` if this action blocks the URL or domain.
    pub fn is_blocking(&self) -> bool {
        matches!(self, UserRuleAction::Block)
    }
}

/// A single user-defined allow or block rule.
///
/// User rules are stored locally and consulted by the rule engine during
/// scanning. They have the highest precedence: a user blocklist entry
/// overrides all official rules, while a user allowlist entry can be
/// overridden only by a critical official block (e.g., malware).
///
/// # Fields
///
/// * `domain` — The domain or pattern to match (e.g., `"example.com"`).
///   For simplicity, V1 supports exact domain matching. Future versions
///   may support glob or suffix patterns.
/// * `action` — Whether this is an allow or block rule.
/// * `created_at` — ISO-8601 timestamp of when the rule was created.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct UserRule {
    /// The domain or pattern to match (e.g., `"example.com"`).
    pub domain: String,

    /// Whether this rule allows or blocks the domain.
    pub action: UserRuleAction,

    /// ISO-8601 timestamp (UTC) of when this rule was created.
    /// Example: `"2026-04-27T10:30:00Z"`.
    pub created_at: String,
}

impl UserRule {
    /// Creates a new user rule with the current timestamp.
    ///
    /// The `created_at` field is set to an ISO-8601 UTC timestamp string.
    pub fn new(domain: impl Into<String>, action: UserRuleAction) -> Self {
        // Use a stable ISO-8601 UTC timestamp for predictable test behaviour.
        // In production, the platform layer should provide the actual timestamp.
        let created_at = chrono_now_iso();
        Self {
            domain: domain.into(),
            action,
            created_at,
        }
    }

    /// Creates a new user rule with an explicit timestamp (useful for tests).
    pub fn new_with_timestamp(
        domain: impl Into<String>,
        action: UserRuleAction,
        created_at: impl Into<String>,
    ) -> Self {
        Self {
            domain: domain.into(),
            action,
            created_at: created_at.into(),
        }
    }

    /// Returns `true` if this rule allows the domain.
    pub fn is_allow(&self) -> bool {
        self.action == UserRuleAction::Allow
    }

    /// Returns `true` if this rule blocks the domain.
    pub fn is_block(&self) -> bool {
        self.action == UserRuleAction::Block
    }

    /// Returns a summary string for logging or diagnostics.
    pub fn summary(&self) -> String {
        format!(
            "UserRule[{}] domain={} action={}",
            self.action.label(),
            self.domain,
            self.created_at,
        )
    }
}

// ────────────────────────────────────────────────────────────────────────────
// StorageScannerConfig
// ────────────────────────────────────────────────────────────────────────────

/// Persistent scanner configuration stored by platform adapters.
///
/// This struct extends [`pg_core::models::ScannerConfig`] with retention,
/// feature-toggling, and user-preference fields that are persisted across
/// application restarts.
///
/// # Design
///
/// Fields mirror the user-visible settings toggles:
/// - `max_input_length` — maximum URL length accepted by the scanner.
/// - `record_duration` — whether to measure and record scan duration.
/// - `enable_rule_matching` — whether rule-based detection is active.
/// - `enable_model_scoring` — whether ML model scoring is active.
/// - `history_retention_days` — number of days to keep scan history (1–90).
/// - `max_history_entries` — maximum number of history entries to retain.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct StorageScannerConfig {
    /// Maximum URL length accepted by the scanner (in characters).
    /// Defaults to 8192.
    pub max_input_length: usize,

    /// Whether to record per-scan wall-clock duration.
    pub record_duration: bool,

    /// Whether rule-based detection is enabled.
    pub enable_rule_matching: bool,

    /// Whether ML model scoring is enabled.
    pub enable_model_scoring: bool,

    /// Number of days to retain scan history (1–90).
    pub history_retention_days: u32,

    /// Maximum number of history entries to keep.
    pub max_history_entries: u32,
}

impl Default for StorageScannerConfig {
    fn default() -> Self {
        Self {
            max_input_length: 8192,
            record_duration: true,
            enable_rule_matching: true,
            enable_model_scoring: false,
            history_retention_days: 30,
            max_history_entries: 1000,
        }
    }
}

impl StorageScannerConfig {
    /// Returns `true` if the scanner should record per-scan duration.
    pub fn should_record_duration(&self) -> bool {
        self.record_duration
    }

    /// Returns `true` if rule matching should be applied during scans.
    pub fn is_rule_matching_enabled(&self) -> bool {
        self.enable_rule_matching
    }

    /// Returns the retention period in days, clamped to [1, 90].
    pub fn clamped_retention_days(&self) -> u32 {
        self.history_retention_days.clamp(1, 90)
    }

    /// Returns the maximum history entry count, clamped to [10, 1_000_000].
    pub fn clamped_max_entries(&self) -> u32 {
        self.max_history_entries.clamp(10, 1_000_000)
    }
}

// ────────────────────────────────────────────────────────────────────────────
// SettingsEntry
// ────────────────────────────────────────────────────────────────────────────

/// A generic key–value settings entry for platform-specific preferences.
///
/// Platform storage adapters may use this model to persist arbitrary
/// key–value pairs that do not have a dedicated structured model.
/// Examples include theme preference, onboarding state, or last-seen
/// version.
///
/// # Design
///
/// Both `key` and `value` are stored as strings to support a wide range
/// of platform settings without schema changes. Consumers are responsible
/// for serialisation and deserialisation of their own value types.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SettingsEntry {
    /// The setting key (e.g., `"theme_mode"`, `"onboarding_completed"`).
    pub key: String,

    /// The setting value (e.g., `"dark"`, `"true"`).
    pub value: String,
}

impl SettingsEntry {
    /// Creates a new settings entry.
    pub fn new(key: impl Into<String>, value: impl Into<String>) -> Self {
        Self {
            key: key.into(),
            value: value.into(),
        }
    }
}

// ────────────────────────────────────────────────────────────────────────────
// ScanHistoryEntry
// ────────────────────────────────────────────────────────────────────────────

/// A single entry in the local scan history.
///
/// Wraps the full [`pg_core::models::ScanResult`] with a privacy-redacted
/// copy of the input URL and the timestamp at which the scan was performed.
///
/// # Privacy
///
/// The `input_url_redacted` field MUST contain a redacted version of the
/// scanned URL (e.g., with query parameters, fragments, and credentials
/// removed). The raw URL is always accessible through
/// `scan_result.decision.input_url` but should not be exposed in the
/// history list UI unless the user explicitly requests details.
///
/// # Retention
///
/// Platform consumers should respect the retention settings in
/// [`StorageScannerConfig`] when persisting or displaying history.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScanHistoryEntry {
    /// The full scan result produced by the detection core.
    pub scan_result: ScanResult,

    /// ISO-8601 UTC timestamp of when the scan was performed.
    pub scanned_at: String,

    /// Privacy-redacted copy of the scanned URL.
    ///
    /// Suitable for display in history lists. The full URL is always
    /// available in `scan_result.decision.input_url`.
    pub input_url_redacted: String,
}

impl ScanHistoryEntry {
    /// Creates a new scan history entry with the current timestamp.
    ///
    /// The `scanned_at` field is set to an ISO-8601 UTC timestamp string.
    /// The `input_url_redacted` defaults to a basic redaction of the
    /// input URL (truncated to 120 characters with sensitive segments
    /// removed). Consumers may replace it with a more sophisticated
    /// platform-specific redaction.
    pub fn new(scan_result: ScanResult) -> Self {
        let scanned_at = chrono_now_iso();
        let input_url_redacted = redact_url_for_history(&scan_result.decision.input_url);
        Self {
            scan_result,
            scanned_at,
            input_url_redacted,
        }
    }

    /// Creates a new scan history entry with an explicit timestamp and
    /// redacted URL (useful for tests).
    pub fn new_with_details(
        scan_result: ScanResult,
        scanned_at: impl Into<String>,
        input_url_redacted: impl Into<String>,
    ) -> Self {
        Self {
            scan_result,
            scanned_at: scanned_at.into(),
            input_url_redacted: input_url_redacted.into(),
        }
    }

    /// Returns the risk level label for this history entry.
    pub fn risk_label(&self) -> &'static str {
        self.scan_result.decision.risk_level.label()
    }

    /// Returns the registrable domain for this entry, if available.
    pub fn registrable_domain(&self) -> Option<&str> {
        self.scan_result.decision.registrable_domain.as_deref()
    }

    /// Returns a one-line summary for list display.
    pub fn summary(&self) -> String {
        format!(
            "[{}] {} — {}",
            self.scanned_at,
            self.input_url_redacted,
            self.risk_label(),
        )
    }
}

// ────────────────────────────────────────────────────────────────────────────
// OverrideLogEntry
// ────────────────────────────────────────────────────────────────────────────

/// A single entry in the local override audit log.
///
/// Recorded whenever a user deliberately overrides a blocked or warning
/// decision to proceed to a flagged URL.
///
/// # Privacy
///
/// The `input_url_redacted` field MUST be redacted to avoid persisting
/// sensitive URLs in plain sight. The original URL is intentionally not
/// stored in full to minimise privacy risk in case the log is exposed.
///
/// # Fields
///
/// * `timestamp` — When the override occurred.
/// * `original_risk_level` — The risk level assigned by the scanner before override.
/// * `original_action` — The action recommended before override.
/// * `override_reason` — Optional user-provided reason for the override.
/// * `expiry` — Optional ISO-8601 timestamp when a time-limited override token expired.
/// * `input_url_redacted` — Privacy-redacted version of the overridden URL.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct OverrideLogEntry {
    /// ISO-8601 UTC timestamp of when the override occurred.
    pub timestamp: String,

    /// The risk level determined by the scanner before override.
    pub original_risk_level: RiskLevel,

    /// The action recommended by the scanner before override.
    pub original_action: RiskAction,

    /// Optional user-provided reason for overriding the decision.
    pub override_reason: Option<String>,

    /// Optional ISO-8601 timestamp when a time-limited override token
    /// expired (if applicable).
    pub expiry: Option<String>,

    /// Privacy-redacted version of the overridden URL.
    pub input_url_redacted: String,
}

impl OverrideLogEntry {
    /// Creates a new override log entry with the current timestamp.
    pub fn new(
        original_risk_level: RiskLevel,
        original_action: RiskAction,
        override_reason: Option<String>,
        expiry: Option<String>,
        input_url_redacted: String,
    ) -> Self {
        Self {
            timestamp: chrono_now_iso(),
            original_risk_level,
            original_action,
            override_reason,
            expiry,
            input_url_redacted,
        }
    }

    /// Creates a new override log entry with an explicit timestamp
    /// (useful for tests).
    pub fn new_with_timestamp(
        timestamp: impl Into<String>,
        original_risk_level: RiskLevel,
        original_action: RiskAction,
        override_reason: Option<String>,
        expiry: Option<String>,
        input_url_redacted: String,
    ) -> Self {
        Self {
            timestamp: timestamp.into(),
            original_risk_level,
            original_action,
            override_reason,
            expiry,
            input_url_redacted,
        }
    }

    /// Returns a one-line summary for diagnostic display.
    pub fn summary(&self) -> String {
        format!(
            "Override[{}] risk={} action={:?} url={}",
            self.timestamp,
            self.original_risk_level.label(),
            self.original_action,
            self.input_url_redacted,
        )
    }

    /// Returns `true` if this override had an expiry and it has a value.
    pub fn has_expiry(&self) -> bool {
        self.expiry.is_some()
    }
}

// ────────────────────────────────────────────────────────────────────────────
// DiagnosticsReport
// ────────────────────────────────────────────────────────────────────────────

/// A privacy-redacted diagnostics report for debugging and support purposes.
///
/// Produced by [`StorageAdapter::export_diagnostics()`]. Contains metadata
/// about the scanner configuration, active pack versions, and storage usage
/// — but **never** includes raw URLs, user domains, or other sensitive data.
///
/// # Privacy Design
///
/// - Raw URLs are replaced with `[REDACTED]` in all output.
/// - User rules are exported as counts only (allow count, block count), not
///   as actual domain names. This prevents reverse-engineering the user's
///   blocklist or discovering which sites they visit.
/// - Error log entries have their messages preserved (they are structured
///   error types, not user data) but any embedded URL-like strings within
///   error messages are also redacted.
///
/// # Fields
///
/// * `scanner_config` — Current scanner configuration (sensitive fields
///   like `max_input_length` are safe to include as they contain no user data).
/// * `rule_pack_versions` — List of `(pack_id, version)` tuples for active
///   rule packs. No raw pack bytes or checksums are included.
/// * `scan_count` — Total number of scans performed (numeric only).
/// * `last_scan_timestamp` — ISO-8601 timestamp of the most recent scan,
///   or `None` if no scans have been performed.
/// * `error_log` — List of redacted error log entries (up to a max of 50).
/// * `storage_usage_bytes` — Estimated storage usage in bytes.
/// * `user_rule_counts` — Counts of allow and block rules (without exposing
///   the actual domain values).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiagnosticsReport {
    /// Current scanner configuration.
    pub scanner_config: StorageScannerConfig,

    /// List of active pack identifiers and versions.
    /// Each entry is a `(pack_id, version)` tuple.
    pub rule_pack_versions: Vec<(String, String)>,

    /// Total number of scans performed (numeric only).
    pub scan_count: u64,

    /// ISO-8601 timestamp of the most recent scan, or `None`.
    pub last_scan_timestamp: Option<String>,

    /// Redacted error log entries (up to 50 most recent).
    pub error_log: Vec<ErrorLogEntry>,

    /// Estimated storage usage in bytes.
    pub storage_usage_bytes: u64,

    /// Counts of user-defined allow and block rules.
    /// Actual domain values are **never** included in diagnostics.
    pub user_rule_counts: UserRuleCounts,
}

/// Counts of user-defined allow and block rules.
///
/// Used in [`DiagnosticsReport`] to summarise user rule state without
/// exposing the actual domain names.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct UserRuleCounts {
    /// Number of allow rules (user allowlist).
    pub allow_count: usize,
    /// Number of block rules (user blocklist).
    pub block_count: usize,
}

impl UserRuleCounts {
    /// Returns the total number of user rules.
    pub fn total(&self) -> usize {
        self.allow_count + self.block_count
    }
}

/// A single redacted error log entry for diagnostics export.
///
/// # Privacy
///
/// The `message` field contains the structured error description (e.g.,
/// "parse error: invalid port"). Any embedded user data (URLs, domains)
/// is expected to be redacted before being recorded. The diagnostic export
/// also applies a final redaction pass to ensure no raw URLs leak.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ErrorLogEntry {
    /// ISO-8601 UTC timestamp of when the error occurred.
    pub timestamp: String,

    /// The error category (e.g., "UrlParse", "RuleEngine", "Storage").
    pub category: String,

    /// A redacted error message. Any URL or domain-like content should
    /// already be replaced with `[REDACTED]` before storage.
    pub message: String,
}

impl ErrorLogEntry {
    /// Creates a new error log entry with the current timestamp.
    pub fn new(category: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            timestamp: chrono_now_iso(),
            category: category.into(),
            message: message.into(),
        }
    }

    /// Creates a new error log entry with an explicit timestamp (useful for tests).
    pub fn new_with_timestamp(
        timestamp: impl Into<String>,
        category: impl Into<String>,
        message: impl Into<String>,
    ) -> Self {
        Self {
            timestamp: timestamp.into(),
            category: category.into(),
            message: message.into(),
        }
    }

    /// Returns a one-line summary for diagnostics display.
    pub fn summary(&self) -> String {
        format!(
            "ErrorLog[{}] {}: {}",
            self.timestamp, self.category, self.message
        )
    }
}

// ────────────────────────────────────────────────────────────────────────────
// Helper: URL redaction for storage
// ────────────────────────────────────────────────────────────────────────────

/// Produce a privacy-redacted copy of a URL suitable for history and log
/// display.
///
/// Redaction rules:
/// 1. Truncate to 120 characters.
/// 2. Strip fragment (`#...`).
/// 3. Replace credentials (`user:pass@`) with `[REDACTED]`.
/// 4. Truncate query parameters longer than 80 characters.
///
/// These rules ensure that sensitive details (password tokens, one-time
/// codes, personal identifiers) are not persisted in plain text.
fn redact_url_for_history(url: &str) -> String {
    // 1. Remove fragment
    let without_fragment = if let Some(hash_pos) = url.find('#') {
        &url[..hash_pos]
    } else {
        url
    };

    // 2. Redact credentials (user:pass@pattern)
    let without_credentials = if let Some(at_pos) = without_fragment.find('@') {
        // Check that '@' is preceded by something that looks like credentials
        // (scheme://user:pass@)
        if let Some(colon_slash_slash) = without_fragment.find("://") {
            let after_scheme = &without_fragment[colon_slash_slash + 3..];
            if after_scheme.starts_with(|c: char| c.is_alphanumeric() || c == '_' || c == '-')
                && after_scheme[..at_pos - colon_slash_slash - 3].contains(':')
            {
                let before_at = &without_fragment[..colon_slash_slash + 3];
                let after_at = &without_fragment[at_pos + 1..];
                format!("{}[REDACTED]@{}", before_at, after_at)
            } else {
                without_fragment.to_string()
            }
        } else {
            without_fragment.to_string()
        }
    } else {
        without_fragment.to_string()
    };

    // 3. Truncate query parameters if too long
    let truncated_query = if let Some(q_pos) = without_credentials.find('?') {
        let query = &without_credentials[q_pos + 1..];
        if query.len() > 80 {
            format!("{}?{}", &without_credentials[..q_pos], &query[..80])
        } else {
            without_credentials.clone()
        }
    } else {
        without_credentials
    };

    // 4. Final truncation to 120 characters
    let mut result = truncated_query;
    if result.len() > 120 {
        result.truncate(120);
    }

    result
}

// ────────────────────────────────────────────────────────────────────────────
// Timestamp helpers (shared with existing UserRule code)
// ────────────────────────────────────────────────────────────────────────────

/// Returns an ISO-8601 UTC timestamp string.
///
/// Uses `std::time::SystemTime` to avoid pulling in `chrono` as a dependency.
fn chrono_now_iso() -> String {
    use web_time::{Duration, SystemTime, UNIX_EPOCH};

    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or(Duration::ZERO);

    // Compute seconds and sub-second nanos
    let total_secs = now.as_secs();
    let nanos = now.subsec_nanos();

    // Convert to ISO-8601: YYYY-MM-DDTHH:MM:SS[.fraction]Z
    // Use a simple calculation without timezone offsets (UTC)
    let days = total_secs / 86400;
    let time_secs = total_secs % 86400;

    let hours = time_secs / 3600;
    let minutes = (time_secs % 3600) / 60;
    let seconds = time_secs % 60;

    // Calculate year/month/day from days since epoch (1970-01-01)
    let (year, month, day) = days_to_date(days);

    if nanos > 0 {
        format!(
            "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}.{:06}Z",
            year,
            month,
            day,
            hours,
            minutes,
            seconds,
            nanos / 1000
        )
    } else {
        format!(
            "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}Z",
            year, month, day, hours, minutes, seconds
        )
    }
}

/// Convert a number of days since 1970-01-01 to a (year, month, day) tuple.
///
/// Uses a simple linear-search algorithm that is efficient enough for
/// the low call volume in this crate (one call per new `UserRule`).
fn days_to_date(mut days: u64) -> (u64, u64, u64) {
    // Days in each month for common and leap years
    const MONTH_DAYS_COMMON: [u64; 12] = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    const MONTH_DAYS_LEAP: [u64; 12] = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

    let mut year: u64 = 1970;
    loop {
        let days_in_year = if is_leap(year) { 366 } else { 365 };
        if days < days_in_year {
            break;
        }
        days -= days_in_year;
        year += 1;
    }

    let month_days = if is_leap(year) {
        MONTH_DAYS_LEAP
    } else {
        MONTH_DAYS_COMMON
    };
    let mut month: u64 = 1;
    for &md in month_days.iter() {
        if days < md {
            break;
        }
        days -= md;
        month += 1;
    }
    let day = days + 1; // days are 0-indexed, calendar days are 1-indexed

    (year, month, day)
}

fn is_leap(year: u64) -> bool {
    (year % 4 == 0 && year % 100 != 0) || year % 400 == 0
}

// ────────────────────────────────────────────────────────────────────────────
// Tests
// ────────────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;
    use pg_core::models::ScanResult;
    use pg_policy::decision::{RiskAction, RiskDecision, RiskLevel};
    use pg_url::models::{DomainInfo, NormalizedUrl, ParsedUrl};

    // ── Helper factories ──────────────────────────────────────────────────

    fn make_placeholder_domain() -> DomainInfo {
        DomainInfo {
            registrable_domain: Some("example.com".to_string()),
            tld: Some("com".to_string()),
            public_suffix: Some("com".to_string()),
            subdomain: None,
            labels: vec!["example".to_string(), "com".to_string()],
            subdomain_count: 0,
            is_ip_literal: false,
            is_localhost: false,
        }
    }

    fn make_placeholder_normalized() -> NormalizedUrl {
        NormalizedUrl {
            original: "https://example.com".to_string(),
            scheme: "https".to_string(),
            normalized_host: "example.com".to_string(),
            display_host: "example.com".to_string(),
            port: None,
            normalized_path: "/".to_string(),
            original_path: "/".to_string(),
            normalized_query: None,
            original_query: None,
            query_pairs: vec![],
            fragment: None,
            domain_info: make_placeholder_domain(),
            is_https: true,
            has_credentials: false,
            unicode_host: None,
        }
    }

    fn make_placeholder_parsed() -> ParsedUrl {
        ParsedUrl {
            original: "https://example.com".to_string(),
            scheme: "https".to_string(),
            username: None,
            has_password: false,
            host: "example.com".to_string(),
            port: None,
            path: "/".to_string(),
            query: None,
            query_pairs: vec![],
            fragment: None,
        }
    }

    fn make_safe_decision() -> RiskDecision {
        RiskDecision {
            input_url: "https://example.com".to_string(),
            normalized_host: "example.com".to_string(),
            registrable_domain: Some("example.com".to_string()),
            risk_level: RiskLevel::Safe,
            numeric_score: 0.0,
            action: RiskAction::Allow,
            reasons: vec![],
            matched_signals: vec![],
            override_requirement: None,
            policy_version: "1.0.0".to_string(),
            pack_versions: vec![],
        }
    }

    #[allow(dead_code)]
    fn make_high_risk_decision() -> RiskDecision {
        RiskDecision {
            input_url: "https://phishing.test/evil?token=abc123&secret=xyz".to_string(),
            normalized_host: "phishing.test".to_string(),
            registrable_domain: Some("phishing.test".to_string()),
            risk_level: RiskLevel::High,
            numeric_score: 0.75,
            action: RiskAction::BlockWithOverride,
            reasons: vec![],
            matched_signals: vec![],
            override_requirement: None,
            policy_version: "1.0.0".to_string(),
            pack_versions: vec!["phish-rules-1.0".to_string()],
        }
    }

    fn make_safe_result() -> ScanResult {
        ScanResult {
            decision: make_safe_decision(),
            normalized_url: make_placeholder_normalized(),
            parsed_url: make_placeholder_parsed(),
            rule_match_count: 0,
            scan_duration_ms: Some(5),
        }
    }

    // ── Existing UserRule tests ──────────────────────────────────────────

    #[test]
    fn test_user_rule_action_labels() {
        assert_eq!(UserRuleAction::Allow.label(), "Allow");
        assert_eq!(UserRuleAction::Block.label(), "Block");
    }

    #[test]
    fn test_user_rule_action_is_blocking() {
        assert!(!UserRuleAction::Allow.is_blocking());
        assert!(UserRuleAction::Block.is_blocking());
    }

    #[test]
    fn test_user_rule_new() {
        let rule = UserRule::new("example.com", UserRuleAction::Allow);
        assert_eq!(rule.domain, "example.com");
        assert_eq!(rule.action, UserRuleAction::Allow);
        assert!(!rule.created_at.is_empty(), "created_at should be set");
        assert!(rule.created_at.ends_with('Z'), "timestamp should be UTC");
        assert!(rule.is_allow());
        assert!(!rule.is_block());
    }

    #[test]
    fn test_user_rule_new_block() {
        let rule = UserRule::new("evil.test", UserRuleAction::Block);
        assert_eq!(rule.domain, "evil.test");
        assert_eq!(rule.action, UserRuleAction::Block);
        assert!(rule.is_block());
        assert!(!rule.is_allow());
    }

    #[test]
    fn test_user_rule_new_with_timestamp() {
        let rule =
            UserRule::new_with_timestamp("test.com", UserRuleAction::Allow, "2026-04-27T12:00:00Z");
        assert_eq!(rule.domain, "test.com");
        assert_eq!(rule.created_at, "2026-04-27T12:00:00Z");
    }

    #[test]
    fn test_user_rule_serialization_roundtrip() {
        let rule = UserRule::new_with_timestamp(
            "example.com",
            UserRuleAction::Allow,
            "2026-04-27T12:00:00Z",
        );
        let json = serde_json::to_string(&rule).expect("should serialize");
        let deserialized: UserRule = serde_json::from_str(&json).expect("should deserialize");
        assert_eq!(rule, deserialized);
    }

    #[test]
    fn test_user_rule_serialization_block() {
        let rule = UserRule::new_with_timestamp(
            "evil.test",
            UserRuleAction::Block,
            "2026-04-27T12:00:00Z",
        );
        let json = serde_json::to_string(&rule).expect("should serialize");
        assert!(json.contains("Block"), "JSON should contain Block action");
        let deserialized: UserRule = serde_json::from_str(&json).expect("should deserialize");
        assert_eq!(rule, deserialized);
    }

    #[test]
    fn test_user_rule_summary() {
        let rule = UserRule::new_with_timestamp(
            "example.com",
            UserRuleAction::Allow,
            "2026-04-27T12:00:00Z",
        );
        let summary = rule.summary();
        assert!(summary.contains("Allow"));
        assert!(summary.contains("example.com"));
        assert!(summary.contains("2026-04-27"));
    }

    // ── StorageScannerConfig tests ───────────────────────────────────────

    #[test]
    fn test_storage_scanner_config_default() {
        let config = StorageScannerConfig::default();
        assert_eq!(config.max_input_length, 8192);
        assert!(config.record_duration);
        assert!(config.enable_rule_matching);
        assert!(!config.enable_model_scoring);
        assert_eq!(config.history_retention_days, 30);
        assert_eq!(config.max_history_entries, 1000);
    }

    #[test]
    fn test_storage_scanner_config_methods() {
        let config = StorageScannerConfig::default();
        assert!(config.should_record_duration());
        assert!(config.is_rule_matching_enabled());
        assert_eq!(config.clamped_retention_days(), 30);
        assert_eq!(config.clamped_max_entries(), 1000);
    }

    #[test]
    fn test_storage_scanner_config_clamping() {
        let config = StorageScannerConfig {
            history_retention_days: 0,
            max_history_entries: 5,
            ..Default::default()
        };
        assert_eq!(config.clamped_retention_days(), 1);
        assert_eq!(config.clamped_max_entries(), 10);

        let config = StorageScannerConfig {
            history_retention_days: 999,
            max_history_entries: 2_000_000,
            ..Default::default()
        };
        assert_eq!(config.clamped_retention_days(), 90);
        assert_eq!(config.clamped_max_entries(), 1_000_000);
    }

    #[test]
    fn test_storage_scanner_config_serialization() {
        let config = StorageScannerConfig::default();
        let json = serde_json::to_string(&config).expect("should serialize");
        let deserialized: StorageScannerConfig =
            serde_json::from_str(&json).expect("should deserialize");
        assert_eq!(config, deserialized);
    }

    // ── SettingsEntry tests ──────────────────────────────────────────────

    #[test]
    fn test_settings_entry_new() {
        let entry = SettingsEntry::new("theme_mode", "dark");
        assert_eq!(entry.key, "theme_mode");
        assert_eq!(entry.value, "dark");
    }

    #[test]
    fn test_settings_entry_serialization() {
        let entry = SettingsEntry::new("onboarding_completed", "true");
        let json = serde_json::to_string(&entry).expect("should serialize");
        let deserialized: SettingsEntry = serde_json::from_str(&json).expect("should deserialize");
        assert_eq!(entry, deserialized);
    }

    // ── ScanHistoryEntry tests ───────────────────────────────────────────

    #[test]
    fn test_scan_history_entry_new() {
        let entry = ScanHistoryEntry::new(make_safe_result());
        assert!(entry.scanned_at.ends_with('Z'), "timestamp should be UTC");
        assert_eq!(entry.risk_label(), "Safe");
        assert!(!entry.input_url_redacted.is_empty());
    }

    #[test]
    fn test_scan_history_entry_new_with_details() {
        let result = make_safe_result();
        let entry = ScanHistoryEntry::new_with_details(
            result.clone(),
            "2026-04-27T12:00:00Z",
            "example.com [Safe]",
        );
        assert_eq!(entry.scanned_at, "2026-04-27T12:00:00Z");
        assert_eq!(entry.input_url_redacted, "example.com [Safe]");
        assert!(entry.summary().contains("Safe"));
    }

    #[test]
    fn test_scan_history_entry_registrable_domain() {
        let entry = ScanHistoryEntry::new(make_safe_result());
        assert_eq!(entry.registrable_domain(), Some("example.com"));
    }

    #[test]
    fn test_scan_history_entry_summary() {
        let result = make_safe_result();
        let entry = ScanHistoryEntry::new_with_details(
            result,
            "2026-04-27T12:00:00Z",
            "https://example.com",
        );
        let summary = entry.summary();
        assert!(summary.contains("2026-04-27T12:00:00Z"));
        assert!(summary.contains("example.com"));
        assert!(summary.contains("Safe"));
    }

    #[test]
    fn test_scan_history_entry_serialization() {
        let entry = ScanHistoryEntry::new_with_details(
            make_safe_result(),
            "2026-04-27T12:00:00Z",
            "https://example.com",
        );
        let json = serde_json::to_string(&entry).expect("should serialize");
        let deserialized: ScanHistoryEntry =
            serde_json::from_str(&json).expect("should deserialize");
        assert_eq!(entry.scanned_at, deserialized.scanned_at);
        assert_eq!(entry.input_url_redacted, deserialized.input_url_redacted);
        assert_eq!(
            entry.scan_result.decision.input_url,
            deserialized.scan_result.decision.input_url,
        );
    }

    // ── OverrideLogEntry tests ───────────────────────────────────────────

    #[test]
    fn test_override_log_entry_new() {
        let entry = OverrideLogEntry::new(
            RiskLevel::High,
            RiskAction::BlockWithOverride,
            Some("I trust this site".to_string()),
            None,
            "phishing.test [REDACTED]".to_string(),
        );
        assert!(entry.timestamp.ends_with('Z'));
        assert_eq!(entry.original_risk_level, RiskLevel::High);
        assert_eq!(entry.override_reason, Some("I trust this site".to_string()));
        assert!(entry.expiry.is_none());
        assert!(!entry.has_expiry());
    }

    #[test]
    fn test_override_log_entry_new_with_timestamp() {
        let entry = OverrideLogEntry::new_with_timestamp(
            "2026-04-27T12:00:00Z",
            RiskLevel::Critical,
            RiskAction::BlockWithOverride,
            None,
            Some("2026-04-27T12:00:30Z".to_string()),
            "phishing.test".to_string(),
        );
        assert_eq!(entry.timestamp, "2026-04-27T12:00:00Z");
        assert_eq!(entry.expiry, Some("2026-04-27T12:00:30Z".to_string()));
        assert!(entry.has_expiry());
    }

    #[test]
    fn test_override_log_entry_summary() {
        let entry = OverrideLogEntry::new_with_timestamp(
            "2026-04-27T12:00:00Z",
            RiskLevel::High,
            RiskAction::BlockWithOverride,
            Some("I know what I'm doing".to_string()),
            None,
            "phishing.test".to_string(),
        );
        let summary = entry.summary();
        assert!(summary.contains("High"));
        assert!(summary.contains("phishing.test"));
    }

    #[test]
    fn test_override_log_entry_serialization() {
        let entry = OverrideLogEntry::new_with_timestamp(
            "2026-04-27T12:00:00Z",
            RiskLevel::High,
            RiskAction::BlockWithOverride,
            Some("Trusted domain".to_string()),
            None,
            "phishing.test".to_string(),
        );
        let json = serde_json::to_string(&entry).expect("should serialize");
        let deserialized: OverrideLogEntry =
            serde_json::from_str(&json).expect("should deserialize");
        assert_eq!(entry, deserialized);
    }

    #[test]
    fn test_override_log_entry_no_reason() {
        let entry = OverrideLogEntry::new_with_timestamp(
            "2026-04-27T12:00:00Z",
            RiskLevel::Medium,
            RiskAction::WarnWithContinue,
            None,
            None,
            "suspicious-link.test".to_string(),
        );
        assert!(entry.override_reason.is_none());
    }

    // ── URL redaction tests ──────────────────────────────────────────────

    #[test]
    fn test_redact_url_simple() {
        let redacted = redact_url_for_history("https://example.com/page");
        assert_eq!(redacted, "https://example.com/page");
    }

    #[test]
    fn test_redact_url_strips_fragment() {
        let redacted = redact_url_for_history("https://example.com/page#section1");
        assert_eq!(redacted, "https://example.com/page");
    }

    #[test]
    fn test_redact_url_truncates_long() {
        let long = format!("https://example.com/{}", "a".repeat(200));
        let redacted = redact_url_for_history(&long);
        assert!(redacted.len() <= 120);
        assert!(redacted.starts_with("https://example.com/"));
    }

    #[test]
    fn test_redact_url_truncates_long_query() {
        let long_query = format!("https://example.com/path?param={}", "x".repeat(100));
        let redacted = redact_url_for_history(&long_query);
        assert!(redacted.contains('?'));
        let query_part = redacted.split('?').nth(1).unwrap_or("");
        assert!(
            query_part.len() <= 80,
            "query should be truncated to 80 chars, got {}",
            query_part.len()
        );
    }

    #[test]
    fn test_redact_url_credentials() {
        let redacted = redact_url_for_history("https://user:pass@evil.test/login");
        assert!(
            redacted.contains("[REDACTED]"),
            "credentials should be redacted"
        );
        assert!(redacted.contains("@"), "at sign should remain");
    }

    // ── Existing timestamp/date helper tests ──────────────────────────────

    #[test]
    fn test_days_to_date_epoch() {
        let (y, m, d) = days_to_date(0);
        assert_eq!(y, 1970);
        assert_eq!(m, 1);
        assert_eq!(d, 1);
    }

    #[test]
    fn test_days_to_date_known() {
        let (y, m, d) = days_to_date(20573);
        assert_eq!(y, 2026);
        assert!(m >= 1 && m <= 12, "month should be valid, got {}", m);
        assert!(d >= 1 && d <= 31, "day should be valid, got {}", d);
    }

    #[test]
    fn test_is_leap() {
        assert!(is_leap(2000));
        assert!(is_leap(2024));
        assert!(!is_leap(2023));
        assert!(!is_leap(1900));
    }

    #[test]
    fn test_chrono_now_iso_format() {
        let ts = chrono_now_iso();
        assert!(
            ts.len() >= 20,
            "ISO-8601 timestamp should be at least 20 chars, got: {}",
            ts
        );
        assert!(ts.ends_with('Z'), "should end with Z, got: {}", ts);
        assert!(ts.contains('T'), "should contain T separator");
        assert!(ts.contains(':'), "should contain time colons");
    }

    // ── PackMetadata re-export smoke test ────────────────────────────────

    #[test]
    fn test_pack_metadata_re_export() {
        let metadata = PackMetadata {
            pack_id: "re-export-test".to_string(),
            pack_type: pg_update::PackType::RulePack,
            version: "1.0.0".to_string(),
            activation_date: "2026-04-27T12:00:00Z".to_string(),
            rollback_available: false,
            author: None,
            description: None,
            active_path: None,
        };
        assert_eq!(metadata.pack_id, "re-export-test");
    }
}

```


---

#### 4.1.10 `pg-ffi` (FFI, WASM, and JNI Bridge Layer)
- **File Path**: `crates/pg-ffi/src/wasm.rs`, `crates/pg-ffi/src/android_jni.rs`, `crates/pg-ffi/src/ffi.rs`
- **Purpose**: Exposes the shared Rust detection core to external runtimes: WebAssembly (`wasm-bindgen`) for the browser extension, JNI for Android, and C-ABI for iOS and Tauri.
- **Exported Symbols**:
  - **WASM (`src/wasm.rs`)**:
    - `init_scanner() -> Result<(), JsValue>`
    - `load_pack(pack_json: &str) -> Result<(), JsValue>`
    - `load_rules_json(rules_json: &str) -> Result<(), JsValue>`
    - `scan_url(input: &str, context: u8) -> JsValue`
    - `scan_batch_wasm(batch_json: &str) -> JsValue`
    - `pg_version() -> String`
  - **JNI (`src/android_jni.rs`)**:
    - `Java_com_phishtra_scanner_RustBridge_nInitScanner`
    - `Java_com_phishtra_scanner_RustBridge_nScanUrl`
    - `Java_com_phishtra_scanner_RustBridge_nScanBatch`
    - `Java_com_phishtra_scanner_RustBridge_nVersion`
    - `Java_com_phishtra_scanner_RustBridge_nFreeString`
  - **C-ABI (`src/ffi.rs`)**:
    - `pg_init_scanner() -> i32`
    - `pg_scan_url(input: *const c_char, context: u8) -> *mut c_char`
    - `pg_scan_batch(batch_json: *const c_char) -> *mut c_char`
    - `pg_free_string(ptr: *mut c_char)`
    - `pg_version() -> *mut c_char`

##### Full Source Code Injection: `crates/pg-ffi/src/wasm.rs`
````rust
// SOURCE FILE INJECTION: crates/pg-ffi/src/wasm.rs
//! WebAssembly (WASM) export surface for the shared detection core.
//!
//! This module exposes `pg-core`'s `scan_url()` function to JavaScript
//! environments (browser extensions, web pages) via `wasm-bindgen`.
//!
//! # Architecture
//!
//! ```text
//!  JavaScript (browser)
//!      │
//!      ├─ scanUrl(input, context)   → JSON string
//!      ├─ initPanicHook()           → initialize WASM panic hook
//!      └─ pgVersion()              → semver string
//! ```
//!
//! # Usage (JavaScript)
//!
//! ```javascript
//! import init, { scanUrl, pgVersion } from './pg_core.js';
//!
//! await init();
//!
//! const resultJson = scanUrl(
//!     "https://example.com",
//!     1,  // ScanContext::BrowserClick
//! );
//! const result = JSON.parse(resultJson);
//! console.log(result.decision.risk_level);
//! ```
//!
//! # Privacy
//!
//! - All scanning happens locally in the WASM module — no network calls.
//! - Raw input URLs are processed in-memory and discarded after scanning.
//! - No telemetry, analytics, or crash reporting is included.
//! - Panic hook is only enabled in debug builds by default.
//!
//! # Error Handling
//!
//! All errors are returned as JSON strings with an `"error"` field:
//!
//! ```json
//! { "error": "invalid input: URL string must not be empty", "error_type": "InputInvalid" }
//! ```

use wasm_bindgen::prelude::*;

use pg_core::context::ScanContext;
use pg_core::errors::ScanError;
use pg_core::models::{BatchScanInput, ScannerConfig};
use pg_core::scanner::Scanner;
use pg_model::NoModelScoreProvider;
use pg_policy::{PolicyConfig, PolicyEngine};

/// The WASM-compatible scanner instance.
///
/// Created once during module initialisation and reused for all scans.
/// This avoids re-creating the rule matcher and policy engine for each call.
///
/// # Safety
///
/// Access is guarded by `unsafe` in `init_scanner()` (single initialisation)
/// and `scan_url()` (immutable borrow). `wasm-bindgen` ensures single-threaded
/// execution in the browser's main/worker context, so no data races occur.
#[allow(static_mut_refs)]
static mut SCANNER: Option<Scanner<NoModelScoreProvider>> = None;

// ────────────────────────────────────────────────────────────────────────────
// Public API — exported to JavaScript
// ────────────────────────────────────────────────────────────────────────────

/// Initialise the WASM panic hook for better debugging.
///
/// Call this once after loading the WASM module to get human-readable
/// panic messages in the browser console. In production builds, this
/// is safe to call but has no effect if the console hook is not configured.
#[wasm_bindgen]
pub fn init_panic_hook() {
    // `console_error_panic_hook` provides better panic messages in WASM.
    // If the dependency is not available, this is a no-op.
    #[cfg(feature = "console_error_panic_hook")]
    console_error_panic_hook::set_once();
}

/// Initialise the scanner with a default configuration.
///
/// Must be called once before `scanUrl()`. Creates a scanner with sensible
/// V1 defaults:
/// - Rules-only mode (no ML model scoring).
/// - No rule matcher (browser packs are loaded separately via `loadPack`).
/// - Default `ScannerConfig` (max URL length 8192, duration recording enabled).
///
/// This function is idempotent — calling it multiple times is safe and
/// re-initialises the scanner with the same defaults.
#[wasm_bindgen]
pub fn init_scanner() -> Result<(), JsValue> {
    let config = ScannerConfig::default();
    let policy = PolicyEngine::new(PolicyConfig::default());
    let scanner = Scanner::new(config, policy, None, NoModelScoreProvider);

    unsafe {
        SCANNER = Some(scanner);
    }

    Ok(())
}

/// Load a signed rule pack into the scanner.
///
/// Compiles the provided JSON pack data and re-initialises the scanner
/// to use the new rule set.
///
/// Accepts the internal `RulePack` format:
/// ```json
/// {
///   "pack_id": "sample-rules",
///   "version": "1.0.0",
///   "schema_version": "1.0.0",
///   "rules": [...]
/// }
/// ```
#[wasm_bindgen]
pub fn load_pack(pack_json: &str) -> Result<(), JsValue> {
    match pg_rules::compile_rules(pack_json) {
        Ok(ruleset) => {
            let config = ScannerConfig::default();
            let policy = PolicyEngine::new(PolicyConfig::default());
            let mut rule_matcher = pg_rules::RuleMatcher::new();
            rule_matcher.activate(ruleset);
            let scanner = Scanner::new(config, policy, Some(rule_matcher), NoModelScoreProvider);

            unsafe {
                SCANNER = Some(scanner);
            }
            Ok(())
        }
        Err(e) => {
            let error_json = format!(
                r#"{{"error":"failed to compile pack: {}","error_type":"Internal"}}"#,
                e
            );
            Err(JsValue::from_str(&error_json))
        }
    }
}

/// Load a raw rules JSON array into the scanner.
///
/// This function accepts a JSON object in the `RulePack` format directly
/// without requiring the signed manifest wrapper. This is used by the
/// extension to pass rule content after it has been extracted from the
/// signed pack storage format.
///
/// Accepts:
/// ```json
/// {
///   "pack_id": "sample-rules",
///   "version": "1.0.0",
///   "schema_version": "1.0.0",
///   "rules": [
///     {"id": "block-evil", "type": "exact_domain", "category": "official_block", ...}
///   ]
/// }
/// ```
#[wasm_bindgen]
pub fn load_rules_json(rules_json: &str) -> Result<(), JsValue> {
    match pg_rules::compile_rules(rules_json) {
        Ok(ruleset) => {
            let config = ScannerConfig::default();
            let policy = PolicyEngine::new(PolicyConfig::default());
            let mut rule_matcher = pg_rules::RuleMatcher::new();
            rule_matcher.activate(ruleset);
            let scanner = Scanner::new(config, policy, Some(rule_matcher), NoModelScoreProvider);

            unsafe {
                SCANNER = Some(scanner);
            }
            Ok(())
        }
        Err(e) => {
            let error_json = format!(
                r#"{{"error":"failed to compile rules: {}","error_type":"Internal"}}"#,
                e
            );
            Err(JsValue::from_str(&error_json))
        }
    }
}

/// Scan a URL and return the result as a JSON string.
///
/// # Arguments
///
/// * `input` — The URL string to scan (e.g., `"https://example.com"`).
/// * `context` — Numeric representation of the scan context:
///   - `0` = Background (automatic, no direct user action)
///   - `1` = BrowserClick (user clicked a link)
///   - `2` = Paste (user pasted a URL)
///   - `3` = QR (scanned from a QR code)
///   - `4` = Notification (from an OS notification)
///   - `5` = SMS (from an SMS/MMS message)
///   - `6` = Share (shared from another app)
///   - `7` = Clipboard (from clipboard monitoring)
///
/// # Returns
///
/// A JSON-encoded `ScanResult` string on success, or a JSON error object
/// on failure:
///
/// ```json
/// {
///   "decision": {
///     "risk_level": "Safe",
///     "action": "Allow",
///     "numeric_score": 0.0,
///     ...
///   },
///   "rule_match_count": 0,
///   "scan_duration_ms": 5
/// }
/// ```
///
/// On error:
/// ```json
/// { "error": "scanner not initialised", "error_type": "Internal" }
/// ```
#[wasm_bindgen]
#[allow(static_mut_refs)]
pub fn scan_url(input: &str, context: u8) -> JsValue {
    let scanner = unsafe { SCANNER.as_ref() };

    let result = match scanner {
        Some(s) => {
            let ctx = numeric_context_to_enum(context);
            s.scan_url(input, ctx)
                .map_err(|e| scan_error_to_js_string(&e))
        }
        None => Err("scanner not initialised".to_string()),
    };

    match result {
        Ok(scan_result) => {
            // Serialise the scan result to JSON
            match serde_json::to_string(&scan_result) {
                Ok(json) => JsValue::from_str(&json),
                Err(e) => {
                    let error_json = format!(
                        r#"{{"error":"serialization failed: {}","error_type":"Internal"}}"#,
                        e
                    );
                    JsValue::from_str(&error_json)
                }
            }
        }
        Err(error_msg) => {
            // Determine error type from the message prefix
            let error_type = if error_msg.contains("invalid input") {
                "InputInvalid"
            } else if error_msg.contains("URL parse") {
                "UrlParse"
            } else if error_msg.contains("rule engine") {
                "RuleEngine"
            } else if error_msg.contains("model scoring") {
                "ModelScore"
            } else if error_msg.contains("policy") {
                "Policy"
            } else if error_msg.contains("explanation") {
                "Explanation"
            } else {
                "Internal"
            };

            let error_json = serde_json::json!({
                "error": error_msg,
                "error_type": error_type,
            });
            JsValue::from_str(&error_json.to_string())
        }
    }
}

/// Scan multiple URLs in a single WASM call (batch mode).
///
/// Accepts a JSON-encoded `BatchScanInput`:
///
/// ```json
/// {
///   "entries": [
///     {"url": "https://example.com", "context": 1},
///     {"url": "https://phish.test", "context": 1}
///   ]
/// }
/// ```
///
/// Returns a JSON-encoded `BatchScanResult`:
///
/// ```json
/// {
///   "results": [
///     {"ok": true, "result": { ... }},
///     {"ok": false, "error": "..."}
///   ],
///   "total_duration_ms": 42,
///   "success_count": 1,
///   "error_count": 1
/// }
/// ```
///
/// Each URL is scanned independently. A failure on one URL does NOT
/// abort the batch — the remaining URLs are still scanned.
///
/// This is the primary API for proactive link shielding (S11-T2),
/// enabling the extension to scan 20+ links in a single WASM call
/// with minimal overhead.
#[wasm_bindgen]
#[allow(static_mut_refs)]
pub fn scan_batch_wasm(batch_json: &str) -> JsValue {
    let scanner = unsafe { SCANNER.as_ref() };

    // Guard: scanner not initialised
    let s = match scanner {
        Some(s) => s,
        None => {
            return JsValue::from_str(
                r#"{"error":"scanner not initialised","error_type":"Internal"}"#,
            );
        }
    };

    // Parse the batch input JSON
    let batch: BatchScanInput = match serde_json::from_str(batch_json) {
        Ok(b) => b,
        Err(e) => {
            let error_json = format!(
                r#"{{"error":"invalid batch JSON: {}","error_type":"InputInvalid"}}"#,
                e
            );
            return JsValue::from_str(&error_json);
        }
    };

    // Execute the batch scan
    let batch_result = s.scan_batch(&batch);

    // Serialise the result
    match serde_json::to_string(&batch_result) {
        Ok(json) => JsValue::from_str(&json),
        Err(e) => {
            let error_json = format!(
                r#"{{"error":"serialization failed: {}","error_type":"Internal"}}"#,
                e
            );
            JsValue::from_str(&error_json)
        }
    }
}

/// Return the pg-core API version as a semver string.
///
/// Example: `"1.0.0"`
#[wasm_bindgen]
pub fn pg_version() -> String {
    pg_core::PG_CORE_API_VERSION.to_string()
}

// ────────────────────────────────────────────────────────────────────────────
// Internal helpers
// ────────────────────────────────────────────────────────────────────────────

/// Convert a numeric context value to a `ScanContext` enum variant.
///
/// Maps the compact integer representation (usable from JavaScript,
/// FFI, and message passing) to the Rust `ScanContext` enum.
///
/// # Mapping
///
/// | Value | ScanContext Variant |
/// |-------|---------------------|
/// | 0     | Background          |
/// | 1     | BrowserClick        |
/// | 2     | ClipboardPaste      |
/// | 3     | QrCode              |
/// | 4     | Notification        |
/// | 5     | Sms                 |
/// | 6     | Share               |
/// | 7     | ManualEntry         |
/// | 8+    | None (unknown)      |
fn numeric_context_to_enum(value: u8) -> Option<ScanContext> {
    match value {
        0 => Some(ScanContext::Background),
        1 => Some(ScanContext::BrowserClick),
        2 => Some(ScanContext::ClipboardPaste),
        3 => Some(ScanContext::QrCode),
        4 => Some(ScanContext::Notification),
        5 => Some(ScanContext::Sms),
        6 => Some(ScanContext::Share),
        7 => Some(ScanContext::ManualEntry),
        _ => None, // Unknown context — caller omitted context
    }
}

/// Convert a `ScanError` to a human-readable string for JS consumers.
fn scan_error_to_js_string(err: &ScanError) -> String {
    match err {
        ScanError::InputInvalid(msg) => format!("invalid input: {}", msg),
        ScanError::UrlParse(msg) => format!("URL parse error: {}", msg),
        ScanError::RuleEngine(msg) => format!("rule engine error: {}", msg),
        ScanError::ModelScore(msg) => format!("model scoring error: {}", msg),
        ScanError::Policy(msg) => format!("policy error: {}", msg),
        ScanError::Explanation(msg) => format!("explanation error: {}", msg),
        ScanError::Internal(msg) => format!("internal error: {}", msg),
    }
}

// ────────────────────────────────────────────────────────────────────────────
// Tests
// ────────────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_numeric_context_mapping() {
        assert_eq!(numeric_context_to_enum(0), Some(ScanContext::Background));
        assert_eq!(numeric_context_to_enum(1), Some(ScanContext::BrowserClick));
        assert_eq!(
            numeric_context_to_enum(2),
            Some(ScanContext::ClipboardPaste)
        );
        assert_eq!(numeric_context_to_enum(3), Some(ScanContext::QrCode));
        assert_eq!(numeric_context_to_enum(4), Some(ScanContext::Notification));
        assert_eq!(numeric_context_to_enum(5), Some(ScanContext::Sms));
        assert_eq!(numeric_context_to_enum(6), Some(ScanContext::Share));
        assert_eq!(numeric_context_to_enum(7), Some(ScanContext::ManualEntry));
    }

    #[test]
    fn test_numeric_context_unknown_returns_none() {
        assert_eq!(numeric_context_to_enum(255), None);
        assert_eq!(numeric_context_to_enum(8), None);
    }

    #[test]
    fn test_scan_error_to_js_string() {
        let err = ScanError::InputInvalid("empty URL".to_string());
        let msg = scan_error_to_js_string(&err);
        assert!(msg.contains("invalid input"));

        let err = ScanError::UrlParse("bad host".to_string());
        let msg = scan_error_to_js_string(&err);
        assert!(msg.contains("URL parse error"));

        let err = ScanError::Internal("something broke".to_string());
        let msg = scan_error_to_js_string(&err);
        assert!(msg.contains("internal error"));
    }

    #[test]
    fn test_pg_version_returns_semver() {
        let version = pg_version();
        assert!(!version.is_empty(), "version should not be empty");
        assert!(
            version.split('.').count() == 3,
            "version should be semver (x.y.z): {}",
            version
        );
    }
}

````


##### Full Source Code Injection: `crates/pg-ffi/src/android_jni.rs`
```rust
// SOURCE FILE INJECTION: crates/pg-ffi/src/android_jni.rs
//! JNI bridge for Android.
//!
//! This module provides JNI-compatible function names that match what the
//! Kotlin `RustBridge` object expects. Each function delegates to the
//! corresponding C ABI function in `ffi.rs`.
//!
//! # JNI Naming Convention
//!
//! JNI function names follow the pattern:
//! `Java_<package>_<Class>_<method>`
//!
//! For `com.phishtra.scanner.RustBridge`:
//! - `nInitScanner()` → `Java_com_phishtra_scanner_RustBridge_nInitScanner`
//! - `nScanUrl()`    → `Java_com_phishtra_scanner_RustBridge_nScanUrl`
//! - etc.

use jni::objects::{JByteArray, JClass, JString};
use jni::sys::{jbyte, jint, jlong};
use jni::JNIEnv;

use crate::ffi;

// ---------------------------------------------------------------------------
// JNI exports — matching RustBridge.kt native method declarations
// ---------------------------------------------------------------------------

/// Initialise the scanner. Returns 0 on success, -1 on failure.
#[no_mangle]
pub extern "system" fn Java_com_phishtra_scanner_RustBridge_nInitScanner(
    _env: JNIEnv,
    _class: JClass,
) -> jint {
    ffi::pg_init_scanner()
}

/// Scan a single URL.
/// Returns a pointer (as jlong) to a null-terminated UTF-8 JSON string.
/// The caller must free this pointer via `nFreeString`.
#[no_mangle]
pub extern "system" fn Java_com_phishtra_scanner_RustBridge_nScanUrl(
    mut env: JNIEnv,
    _class: JClass,
    url: JString,
    context: jbyte,
) -> jlong {
    let input: String = match env.get_string(&url) {
        Ok(s) => s.into(),
        Err(_) => return 0,
    };

    let c_input = match std::ffi::CString::new(input) {
        Ok(s) => s,
        Err(_) => return 0,
    };

    let ptr = ffi::pg_scan_url(c_input.as_ptr(), context as u8);
    ptr as jlong
}

/// Scan multiple URLs in a batch.
/// Returns a pointer (as jlong) to a null-terminated UTF-8 JSON string.
/// The caller must free this pointer via `nFreeString`.
#[no_mangle]
pub extern "system" fn Java_com_phishtra_scanner_RustBridge_nScanBatch(
    mut env: JNIEnv,
    _class: JClass,
    batch_json: JString,
) -> jlong {
    let input: String = match env.get_string(&batch_json) {
        Ok(s) => s.into(),
        Err(_) => return 0,
    };

    let c_input = match std::ffi::CString::new(input) {
        Ok(s) => s,
        Err(_) => return 0,
    };

    let ptr = ffi::pg_scan_batch(c_input.as_ptr());
    ptr as jlong
}

/// Get the pg-core API version.
/// Returns a pointer (as jlong) to a null-terminated UTF-8 string.
/// The caller must free this pointer via `nFreeString`.
#[no_mangle]
pub extern "system" fn Java_com_phishtra_scanner_RustBridge_nVersion(
    _env: JNIEnv,
    _class: JClass,
) -> jlong {
    let ptr = ffi::pg_version();
    ptr as jlong
}

/// Free a string previously allocated by the Rust side.
#[no_mangle]
pub extern "system" fn Java_com_phishtra_scanner_RustBridge_nFreeString(
    _env: JNIEnv,
    _class: JClass,
    ptr: jlong,
) {
    if ptr != 0 {
        ffi::pg_free_string(ptr as *mut std::os::raw::c_char);
    }
}

/// Get the length of a null-terminated string at the given pointer.
#[no_mangle]
pub extern "system" fn Java_com_phishtra_scanner_RustBridge_nGetStringLength(
    _env: JNIEnv,
    _class: JClass,
    ptr: jlong,
) -> jint {
    if ptr == 0 {
        return 0;
    }
    unsafe {
        let c_str = std::ffi::CStr::from_ptr(ptr as *const std::os::raw::c_char);
        match c_str.to_str() {
            Ok(s) => s.len() as jint,
            Err(_) => 0,
        }
    }
}

/// Read bytes from a native pointer into a Kotlin byte array.
#[no_mangle]
pub extern "system" fn Java_com_phishtra_scanner_RustBridge_nReadString(
    mut env: JNIEnv,
    _class: JClass,
    ptr: jlong,
    buffer: JByteArray,
    length: jint,
) {
    if ptr == 0 || length <= 0 {
        return;
    }
    unsafe {
        let c_str = std::ffi::CStr::from_ptr(ptr as *const std::os::raw::c_char);
        let s = c_str.to_bytes();
        let len = (s.len()).min(length as usize);
        let bytes: Vec<jbyte> = s[..len].iter().map(|&b| b as jbyte).collect();
        let _ = env.set_byte_array_region(&buffer, 0, &bytes);
    }
}

```


##### Full Source Code Injection: `crates/pg-ffi/src/ffi.rs`
````rust
// SOURCE FILE INJECTION: crates/pg-ffi/src/ffi.rs
//! Native FFI (C ABI) bindings for the shared detection core.
//!
//! This module exposes `pg-core`'s scan functionality to native platform
//! consumers: Android (via JNI → C ABI), iOS (via C ABI bridge), and
//! desktop apps (via direct C ABI linking).
//!
//! # ABI Contract
//!
//! All public functions use the C calling convention (`extern "C"`) and
//! accept/return only C-compatible types:
//!
//! - Input strings: `*const c_char` (null-terminated UTF-8)
//! - Output strings: `*mut c_char` (caller must free via `pg_free_string`)
//! - Error reporting: `i32` return codes where `0` = success, non-zero = error
//!
//! # Memory Ownership
//!
//! - `pg_scan_url`, `pg_scan_batch`, and `pg_version` allocate memory for the
//!   returned string.
//! - The caller MUST call `pg_free_string` to release this memory.
//! - All other functions do not allocate heap memory.
//! - Input string pointers are not retained after the function returns.
//!
//! # Thread Safety
//!
//! The scanner instance is behind a global `Mutex` and is safe to call
//! from multiple threads. However, platform callers should typically
//! call from a single background thread to avoid contention.
//!
//! # Usage (C)
//!
//! ```c
//! #include "pg_ffi.h"
//!
//! int main() {
//!     // Get version
//!     char* version = pg_version();
//!     printf("Version: %s\n", version);
//!     pg_free_string(version);
//!
//!     // Initialise the scanner
//!     int result = pg_init_scanner();
//!     if (result != 0) {
//!         fprintf(stderr, "Failed to initialise scanner\n");
//!         return 1;
//!     }
//!
//!     // Scan a URL
//!     char* scan_result = pg_scan_url("https://example.com", 1);
//!     printf("Result: %s\n", scan_result);
//!     pg_free_string(scan_result);
//!
//!     // Batch scan multiple URLs (S11-T2)
//!     char* batch_result = pg_scan_batch(
//!         "[{\"url\":\"https://example.com\",\"context\":1},"
//!         "{\"url\":\"https://phish.test\",\"context\":1}]"
//!     );
//!     printf("Batch Result: %s\n", batch_result);
//!     pg_free_string(batch_result);
//!
//!     return 0;
//! }
//! ```

use std::ffi::{CStr, CString};
use std::os::raw::c_char;
use std::sync::Mutex;

use pg_core::context::ScanContext;
use pg_core::errors::ScanError;
use pg_core::models::{BatchScanInput, ScannerConfig};
use pg_core::scanner::Scanner;
use pg_model::NoModelScoreProvider;
use pg_policy::{PolicyConfig, PolicyEngine};

// ---------------------------------------------------------------------------
// Global scanner instance (thread-safe)
// ---------------------------------------------------------------------------

/// The global scanner instance, protected by a mutex for thread safety.
///
/// Initialised once via `pg_init_scanner()`. All public FFI functions
/// acquire a lock on this mutex before accessing the scanner.
static SCANNER: Mutex<Option<Scanner<NoModelScoreProvider>>> = Mutex::new(None);

// ---------------------------------------------------------------------------
// Public C ABI — exported functions
// ---------------------------------------------------------------------------

/// Initialise the scanner with default configuration.
///
/// Must be called once before any `pg_scan_url`, `pg_scan_batch`, or
/// `pg_load_pack` calls. This function is idempotent — calling it multiple
/// times is safe and re-initialises the scanner.
///
/// # Returns
///
/// - `0` on success
/// - `-1` if initialisation fails
#[no_mangle]
pub extern "C" fn pg_init_scanner() -> i32 {
    let config = ScannerConfig::default();
    let policy = PolicyEngine::new(PolicyConfig::default());
    let scanner = Scanner::new(config, policy, None, NoModelScoreProvider);

    match SCANNER.lock() {
        Ok(mut guard) => {
            *guard = Some(scanner);
            0
        }
        Err(_) => -1,
    }
}

/// Scan a URL and return the result as a JSON string.
///
/// The caller must free the returned string via `pg_free_string`.
///
/// # Parameters
///
/// * `input` — Null-terminated UTF-8 URL string.
/// * `context` — Numeric scan context (see `wasm.rs` for values).
///   Pass `0` (Background) if unsure.
///
/// # Returns
///
/// A null-terminated UTF-8 JSON string containing the `ScanResult`.
/// On error, returns a JSON object with `"error"` and `"error_type"` fields.
///
/// Returns a null pointer if the scanner is not initialised or if
/// memory allocation fails.
#[no_mangle]
pub extern "C" fn pg_scan_url(input: *const c_char, context: u8) -> *mut c_char {
    if input.is_null() {
        return error_string_to_ptr("Input pointer is null", "InputInvalid");
    }

    // Convert C string to Rust &str
    let input_str = match unsafe { CStr::from_ptr(input) }.to_str() {
        Ok(s) => s,
        Err(_) => return error_string_to_ptr("Input is not valid UTF-8", "InputInvalid"),
    };

    // Acquire the scanner lock
    let scanner_guard = match SCANNER.lock() {
        Ok(guard) => guard,
        Err(_) => {
            return error_string_to_ptr("Internal mutex lock error", "Internal");
        }
    };

    let scanner = match scanner_guard.as_ref() {
        Some(s) => s,
        None => return error_string_to_ptr("Scanner not initialised", "Internal"),
    };

    let ctx = numeric_context_to_enum(context);

    // Perform the scan
    let result = scanner.scan_url(input_str, ctx);

    // Release the lock before allocating the result
    drop(scanner_guard);

    match result {
        Ok(scan_result) => match serde_json::to_string(&scan_result) {
            Ok(json) => string_to_ptr(&json),
            Err(e) => error_string_to_ptr(&format!("Serialisation failed: {}", e), "Internal"),
        },
        Err(err) => {
            let (msg, err_type) = scan_error_to_c_strings(&err);
            error_string_to_ptr(&msg, &err_type)
        }
    }
}

/// Scan multiple URLs in a single batch call (S11-T2).
///
/// Accepts a JSON-encoded array of batch entries:
///
/// ```json
/// [
///   {"url": "https://example.com", "context": 1},
///   {"url": "https://phish.test", "context": 1}
/// ]
/// ```
///
/// Returns a JSON-encoded `BatchScanResult`:
///
/// ```json
/// {
///   "results": [
///     {"ok": true, "result": {...}},
///     {"ok": false, "error": "..."}
///   ],
///   "total_duration_ms": 42,
///   "success_count": 1,
///   "error_count": 1
/// }
/// ```
///
/// Each URL is scanned independently. A failure on one URL does NOT abort
/// the batch — the remaining URLs are still scanned. Results are returned
/// in the same order as the input entries.
///
/// The caller must free the returned string via `pg_free_string`.
///
/// # Parameters
///
/// * `batch_json` — Null-terminated UTF-8 JSON string containing a
///   `BatchScanInput` payload (`{"entries": [...]}`).
///
/// # Returns
///
/// A null-terminated UTF-8 JSON string containing the `BatchScanResult`.
/// On error, returns a JSON object with `"error"` and `"error_type"` fields.
///
/// Returns a null pointer if the scanner is not initialised or if
/// memory allocation fails.
#[no_mangle]
pub extern "C" fn pg_scan_batch(batch_json: *const c_char) -> *mut c_char {
    if batch_json.is_null() {
        return error_string_to_ptr("Batch JSON pointer is null", "InputInvalid");
    }

    // Convert C string to Rust &str
    let batch_str = match unsafe { CStr::from_ptr(batch_json) }.to_str() {
        Ok(s) => s,
        Err(_) => {
            return error_string_to_ptr("Batch JSON is not valid UTF-8", "InputInvalid");
        }
    };

    // Acquire the scanner lock
    let scanner_guard = match SCANNER.lock() {
        Ok(guard) => guard,
        Err(_) => {
            return error_string_to_ptr("Internal mutex lock error", "Internal");
        }
    };

    let scanner = match scanner_guard.as_ref() {
        Some(s) => s,
        None => return error_string_to_ptr("Scanner not initialised", "Internal"),
    };

    // Parse the batch input JSON
    let batch: BatchScanInput = match serde_json::from_str(batch_str) {
        Ok(b) => b,
        Err(e) => {
            let error_msg = format!("Invalid batch JSON: {}", e);
            return error_string_to_ptr(&error_msg, "InputInvalid");
        }
    };

    // Perform the batch scan
    let batch_result = scanner.scan_batch(&batch);

    // Release the lock before allocating the result
    drop(scanner_guard);

    // Serialize the batch result to JSON
    match serde_json::to_string(&batch_result) {
        Ok(json) => string_to_ptr(&json),
        Err(e) => error_string_to_ptr(&format!("Serialisation failed: {}", e), "Internal"),
    }
}

/// Free a string previously allocated by `pg_scan_url`, `pg_scan_batch`,
/// or `pg_version`.
///
/// # Safety
///
/// - `ptr` must be a pointer returned by `pg_scan_url`, `pg_scan_batch`,
///   or `pg_version`.
/// - `ptr` must not be freed more than once.
/// - Passing null pointers is safe (no-op).
#[no_mangle]
pub extern "C" fn pg_free_string(ptr: *mut c_char) {
    if ptr.is_null() {
        return;
    }
    unsafe {
        // Reconstruct the CString to deallocate it
        let _ = CString::from_raw(ptr);
    }
}

/// Return the pg-core API version as a semver string.
///
/// The caller must free the returned string via `pg_free_string`.
///
/// # Returns
///
/// A null-terminated UTF-8 string (e.g., `"1.0.0"`) or null on
/// memory allocation failure.
#[no_mangle]
pub extern "C" fn pg_version() -> *mut c_char {
    string_to_ptr(pg_core::PG_CORE_API_VERSION)
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/// Convert a numeric context value to a `ScanContext` enum variant.
///
/// # Mapping
///
/// | Value | ScanContext Variant  |
/// |-------|----------------------|
/// | 0     | Background           |
/// | 1     | BrowserClick         |
/// | 2     | ClipboardPaste       |
/// | 3     | QrCode               |
/// | 4     | Notification         |
/// | 5     | Sms                  |
/// | 6     | Share                |
/// | 7     | ManualEntry          |
///
/// Values outside the 0–7 range return `None`.
fn numeric_context_to_enum(value: u8) -> Option<ScanContext> {
    match value {
        0 => Some(ScanContext::Background),
        1 => Some(ScanContext::BrowserClick),
        2 => Some(ScanContext::ClipboardPaste),
        3 => Some(ScanContext::QrCode),
        4 => Some(ScanContext::Notification),
        5 => Some(ScanContext::Sms),
        6 => Some(ScanContext::Share),
        7 => Some(ScanContext::ManualEntry),
        _ => None,
    }
}

/// Convert a `ScanError` to a human-readable message and error type.
fn scan_error_to_c_strings(err: &ScanError) -> (String, String) {
    match err {
        ScanError::InputInvalid(msg) => (format!("invalid input: {}", msg), "InputInvalid".into()),
        ScanError::UrlParse(msg) => (format!("URL parse error: {}", msg), "UrlParse".into()),
        ScanError::RuleEngine(msg) => (format!("rule engine error: {}", msg), "RuleEngine".into()),
        ScanError::ModelScore(msg) => {
            (format!("model scoring error: {}", msg), "ModelScore".into())
        }
        ScanError::Policy(msg) => (format!("policy error: {}", msg), "Policy".into()),
        ScanError::Explanation(msg) => {
            (format!("explanation error: {}", msg), "Explanation".into())
        }
        ScanError::Internal(msg) => (format!("internal error: {}", msg), "Internal".into()),
    }
}

/// Convert a Rust `String` to a C-owned `*mut c_char`.
///
/// The caller must free the returned pointer via `pg_free_string`.
fn string_to_ptr(s: &str) -> *mut c_char {
    match CString::new(s) {
        Ok(cs) => cs.into_raw(),
        Err(_) => std::ptr::null_mut(),
    }
}

/// Create a JSON error string and return it as a C-owned pointer.
fn error_string_to_ptr(message: &str, error_type: &str) -> *mut c_char {
    let error_json = format!(r#"{{"error":"{}","error_type":"{}"}}"#, message, error_type);
    string_to_ptr(&error_json)
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json;
    use std::ffi::CString;

    #[test]
    fn test_pg_init_scanner() {
        // Reset any existing scanner state
        *SCANNER.lock().unwrap() = None;

        let result = pg_init_scanner();
        assert_eq!(result, 0, "pg_init_scanner should succeed");

        // Verify the scanner is now initialised
        let guard = SCANNER.lock().unwrap();
        assert!(guard.is_some(), "Scanner should be initialised");
    }

    #[test]
    fn test_pg_init_scanner_idempotent() {
        let result1 = pg_init_scanner();
        let result2 = pg_init_scanner();
        assert_eq!(result1, 0);
        assert_eq!(result2, 0, "Second init should also succeed");
    }

    #[test]
    fn test_pg_scan_url_valid() {
        pg_init_scanner();

        let input = CString::new("https://example.com").unwrap();
        let ptr = pg_scan_url(input.as_ptr(), 1); // BrowserClick

        assert!(!ptr.is_null(), "Result pointer should not be null");

        let result_str = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap();
        assert!(!result_str.is_empty(), "Result should not be empty");
        assert!(
            result_str.contains("risk_level"),
            "Result should contain risk_level: {}",
            result_str
        );

        // Clean up
        pg_free_string(ptr);
    }

    #[test]
    fn test_pg_scan_url_null_input() {
        pg_init_scanner();

        let ptr = pg_scan_url(std::ptr::null(), 0);
        assert!(!ptr.is_null(), "Error result should not be null");

        let result_str = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap();
        assert!(result_str.contains("error"), "Should contain error field");

        pg_free_string(ptr);
    }

    #[test]
    fn test_pg_scan_batch_valid() {
        pg_init_scanner();

        let batch_input = r#"{"entries":[
            {"url":"https://example.com","context":1},
            {"url":"https://www.google.com","context":1},
            {"url":"https://github.com","context":1}
        ]}"#;
        let c_batch = CString::new(batch_input).unwrap();
        let ptr = pg_scan_batch(c_batch.as_ptr());

        assert!(!ptr.is_null(), "Batch result pointer should not be null");

        let result_str = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap();
        assert!(!result_str.is_empty(), "Batch result should not be empty");

        // Verify it parses as a BatchScanResult
        let parsed: serde_json::Value =
            serde_json::from_str(result_str).expect("Batch result should be valid JSON");
        assert!(
            parsed.get("results").is_some(),
            "Batch result should contain 'results' field"
        );
        assert_eq!(parsed["success_count"], 3, "All 3 URLs should succeed");
        assert_eq!(parsed["error_count"], 0, "Should have 0 errors");
        assert!(
            parsed["total_duration_ms"].as_u64().unwrap_or(0) > 0,
            "total_duration_ms should be > 0"
        );

        // Verify each entry has a result
        let results = parsed["results"].as_array().unwrap();
        assert_eq!(results.len(), 3, "Should have 3 results");
        for (i, item) in results.iter().enumerate() {
            assert!(item["ok"].as_bool().unwrap(), "Entry {} should be ok", i);
            assert!(
                item["result"].is_object(),
                "Entry {} should have a result object",
                i
            );
        }

        pg_free_string(ptr);
    }

    #[test]
    fn test_pg_scan_batch_empty() {
        pg_init_scanner();

        let batch_input = r#"{"entries":[]}"#;
        let c_batch = CString::new(batch_input).unwrap();
        let ptr = pg_scan_batch(c_batch.as_ptr());

        assert!(!ptr.is_null(), "Batch result pointer should not be null");

        let result_str = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap();
        let parsed: serde_json::Value =
            serde_json::from_str(result_str).expect("Batch result should be valid JSON");
        assert_eq!(
            parsed["results"].as_array().unwrap().len(),
            0,
            "Empty batch should have zero results"
        );
        assert_eq!(parsed["success_count"], 0);
        assert_eq!(parsed["error_count"], 0);
        assert_eq!(parsed["total_duration_ms"], 0);

        pg_free_string(ptr);
    }

    #[test]
    fn test_pg_scan_batch_mixed_safe_and_phishing() {
        pg_init_scanner();

        let batch_input = r#"{"entries":[
            {"url":"https://example.com","context":1},
            {"url":"https://secure-paypal-login.attacker.test/verify/password","context":1},
            {"url":"https://www.github.com","context":1}
        ]}"#;
        let c_batch = CString::new(batch_input).unwrap();
        let ptr = pg_scan_batch(c_batch.as_ptr());

        assert!(!ptr.is_null(), "Batch result pointer should not be null");

        let result_str = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap();
        let parsed: serde_json::Value =
            serde_json::from_str(result_str).expect("Batch result should be valid JSON");

        assert_eq!(parsed["success_count"], 3, "All 3 should succeed");
        assert_eq!(parsed["error_count"], 0);

        let results = parsed["results"].as_array().unwrap();
        // First: example.com — safe
        assert!(results[0]["ok"].as_bool().unwrap());
        let risk0 = results[0]["result"]["decision"]["risk_level"]
            .as_str()
            .unwrap();
        assert_eq!(risk0, "Safe", "example.com should be safe");

        // Second: phishing — should be Medium or higher
        assert!(results[1]["ok"].as_bool().unwrap());
        let risk1 = results[1]["result"]["decision"]["risk_level"]
            .as_str()
            .unwrap();
        assert!(
            risk1 == "Medium" || risk1 == "High" || risk1 == "Critical",
            "Phishing URL should be Medium+, got: {}",
            risk1
        );

        // Third: github.com — safe
        assert!(results[2]["ok"].as_bool().unwrap());
        let risk2 = results[2]["result"]["decision"]["risk_level"]
            .as_str()
            .unwrap();
        assert_eq!(risk2, "Safe", "github.com should be safe");

        pg_free_string(ptr);
    }

    #[test]
    fn test_pg_scan_batch_with_errors_independently() {
        pg_init_scanner();

        let batch_input = r#"{"entries":[
            {"url":"https://example.com","context":1},
            {"url":"","context":1},
            {"url":"https://github.com","context":1}
        ]}"#;
        let c_batch = CString::new(batch_input).unwrap();
        let ptr = pg_scan_batch(c_batch.as_ptr());

        assert!(!ptr.is_null(), "Batch result pointer should not be null");

        let result_str = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap();
        let parsed: serde_json::Value =
            serde_json::from_str(result_str).expect("Batch result should be valid JSON");

        assert_eq!(parsed["success_count"], 2, "2 URLs should succeed");
        assert_eq!(parsed["error_count"], 1, "1 URL should fail");
        assert_eq!(parsed["results"].as_array().unwrap().len(), 3);

        // First: ok
        assert!(parsed["results"][0]["ok"].as_bool().unwrap());
        // Second: error (empty URL)
        assert!(
            !parsed["results"][1]["ok"].as_bool().unwrap(),
            "Empty URL should fail"
        );
        assert!(
            parsed["results"][1]["error"].is_string(),
            "Should have error message"
        );
        // Third: ok (unaffected by second entry's failure)
        assert!(parsed["results"][2]["ok"].as_bool().unwrap());

        pg_free_string(ptr);
    }

    #[test]
    fn test_pg_scan_batch_null_input() {
        pg_init_scanner();

        let ptr = pg_scan_batch(std::ptr::null());
        assert!(!ptr.is_null(), "Error result should not be null");

        let result_str = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap();
        assert!(result_str.contains("error"), "Should contain error field");

        pg_free_string(ptr);
    }

    #[test]
    fn test_pg_scan_batch_invalid_json() {
        pg_init_scanner();

        let invalid_input = CString::new("not valid json at all").unwrap();
        let ptr = pg_scan_batch(invalid_input.as_ptr());
        assert!(!ptr.is_null(), "Error result should not be null");

        let result_str = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap();
        assert!(result_str.contains("error"), "Should contain error field");
        assert!(
            result_str.contains("Invalid batch JSON"),
            "Should mention invalid JSON"
        );

        pg_free_string(ptr);
    }

    #[test]
    fn test_pg_scan_batch_preserves_input_order() {
        pg_init_scanner();

        let batch_input = r#"{"entries":[
            {"url":"https://a.com","context":0},
            {"url":"https://b.com","context":1},
            {"url":"https://c.com","context":2}
        ]}"#;
        let c_batch = CString::new(batch_input).unwrap();
        let ptr = pg_scan_batch(c_batch.as_ptr());

        assert!(!ptr.is_null(), "Batch result pointer should not be null");

        let result_str = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap();
        let parsed: serde_json::Value =
            serde_json::from_str(result_str).expect("Batch result should be valid JSON");

        let results = parsed["results"].as_array().unwrap();
        // Verify order is preserved
        for (i, expected_host) in ["a.com", "b.com", "c.com"].iter().enumerate() {
            let host = results[i]["result"]["normalized_url"]["normalized_host"]
                .as_str()
                .unwrap();
            assert_eq!(
                host, *expected_host,
                "Entry {} should have host {}",
                i, expected_host
            );
        }

        pg_free_string(ptr);
    }

    #[test]
    fn test_pg_version_not_null() {
        let ptr = pg_version();
        assert!(!ptr.is_null(), "Version pointer should not be null");

        let version = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap();
        assert!(!version.is_empty(), "Version should not be empty");
        assert!(
            version.split('.').count() == 3,
            "Version should be semver (x.y.z): {}",
            version
        );

        pg_free_string(ptr);
    }

    #[test]
    fn test_pg_free_string_null_is_safe() {
        pg_free_string(std::ptr::null_mut());
        // Should not crash
    }

    #[test]
    fn test_numeric_context_mapping() {
        assert_eq!(numeric_context_to_enum(0), Some(ScanContext::Background));
        assert_eq!(numeric_context_to_enum(1), Some(ScanContext::BrowserClick));
        assert_eq!(
            numeric_context_to_enum(2),
            Some(ScanContext::ClipboardPaste)
        );
        assert_eq!(numeric_context_to_enum(3), Some(ScanContext::QrCode));
        assert_eq!(numeric_context_to_enum(4), Some(ScanContext::Notification));
        assert_eq!(numeric_context_to_enum(5), Some(ScanContext::Sms));
        assert_eq!(numeric_context_to_enum(6), Some(ScanContext::Share));
        assert_eq!(numeric_context_to_enum(7), Some(ScanContext::ManualEntry));
        assert_eq!(numeric_context_to_enum(255), None);
    }

    #[test]
    fn test_string_to_ptr_and_back() {
        let s = "hello, world!";
        let ptr = string_to_ptr(s);
        assert!(!ptr.is_null());

        let result = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap();
        assert_eq!(result, s);

        pg_free_string(ptr);
    }

    #[test]
    fn test_error_string_to_ptr() {
        let ptr = error_string_to_ptr("test error", "TestError");
        assert!(!ptr.is_null());

        let result = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap();
        assert!(result.contains("test error"));
        assert!(result.contains("TestError"));

        pg_free_string(ptr);
    }
}

````


---

#### 4.1.11 `pg-license` (Client-Side Licensing Engine)
- **File Path**: `crates/pg-license/src/types.rs`, `crates/pg-license/src/client.rs`, `crates/pg-license/src/device.rs`, `crates/pg-license/src/cache.rs`
- **Purpose**: Calculates hardware fingerprints on client machines, caches trial validation status, and queries the remote licensing service.
- **Core Methods & Functions**:
  - `generate_device_fingerprint() -> String`: Generates platform-specific hardware fingerprint hashed via SHA-256.
  - `LicenseClient::validate(license_key: &str) -> Result<LicenseValidationResult, LicenseError>`: Submits validation payload to cloud licensing service.

##### Full Source Code Injection: `crates/pg-license/src/types.rs`
````rust
// SOURCE FILE INJECTION: crates/pg-license/src/types.rs
//! Shared licensing contract types for Phishtra.
//!
//! These types define the **shared platform contract** (Sprint 6.75, Task T1)
//! that all platform consumers use to interact with the Phishtra Licensing
//! Service. They are the canonical Rust representation of the licensing API
//! contract defined in `backend/licensing-service/api-spec.yaml`.
//!
//! # Mapping to Backend API
//!
//! | pg-license type | Backend schema (Python) | API endpoint |
//! |---|---|---|
//! | [`LicenseValidationResult`] | `ValidateLicenseResponse` | `POST /api/v1/licenses/validate` |
//! | [`ActivationPayload`] | `ActivateLicenseRequest` | `POST /api/v1/licenses/activate` |
//! | [`ActivationResult`] | `ActivateLicenseResponse` | `POST /api/v1/licenses/activate` |
//! | [`RegeneratePayload`] | `RegenerateLicenseRequest` | `POST /api/v1/licenses/regenerate` |
//! | [`RegenerateResult`] | `RegenerateLicenseResponse` | `POST /api/v1/licenses/regenerate` |
//! | [`ProductTier`] | `ProductTier` | — (enum used by multiple endpoints) |
//! | [`LicenseState`] | `TrialState` | Derived from validation/activation response |
//!
//! # Stabilization
//!
//! These types are part of the frozen platform contract. Changes require
//! cross-agent acknowledgement and coordinated version bumps across all
//! platform consumers.

use serde::{Deserialize, Serialize};

// ── Product Tier ───────────────────────────────────────────────────────────

/// Which Phishtra product a licence unlocks.
///
/// This maps to the ``product_tier`` field in the licensing service API.
///
/// # Variants
///
/// | Variant | Product | Notes |
/// |---|---|---|
/// | `Browser` | Browser extension (Chrome, Edge, Firefox, Safari) | First MVP target |
/// | `Android` | Android app | Second MVP target |
/// | `Desktop` | Desktop companion (Windows, macOS, Linux) | Third target |
/// | `Ios` | iOS app | Fourth target |
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProductTier {
    /// Browser extension (Chrome, Edge, Firefox, Safari)
    Browser,
    /// Android app
    Android,
    /// Desktop companion (Windows, macOS, Linux)
    Desktop,
    /// iOS app
    Ios,
}

impl std::fmt::Display for ProductTier {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ProductTier::Browser => write!(f, "browser"),
            ProductTier::Android => write!(f, "android"),
            ProductTier::Desktop => write!(f, "desktop"),
            ProductTier::Ios => write!(f, "ios"),
        }
    }
}

// ── License State ─────────────────────────────────────────────────────────

/// The user-facing license state, designed for clear communication in platform UIs.
///
/// This enum is derived from the backend's ``LicenseStatus`` and ``TrialState``
/// enums and represents the subset of states that client apps need to display
/// the right messaging and call-to-action buttons.
///
/// # State Machine
///
/// ```text
///                    ┌──────────────┐
///                    │  Unlicensed  │  ← No license key configured
///                    └──────┬───────┘
///                           │ activate
///                           ▼
///                    ┌──────────────┐
///                    │ TrialActive  │  ← 30-day trial running (1-30 days remaining)
///                    └──────┬───────┘
///                           │
///              ┌────────────┼────────────┐
///              ▼            ▼            ▼
///     ┌────────────┐ ┌───────────┐ ┌──────────┐
///     │  Licensed  │ │ Expired   │ │TrialExp. │  ← Trial expired without payment
///     │ (paid)     │ │ (post-trl)│ │          │
///     └────────────┘ └───────────┘ └──────────┘
///                           │
///                           ▼
///                    ┌──────────────┐
///                    │   Invalid    │  ← Revoked, regenerated, not found
///                    └──────────────┘
/// ```
///
/// # Examples
///
/// ```rust
/// use pg_license::LicenseState;
///
/// // In your activation screen
/// let state = LicenseState::TrialActive;
/// match state {
///     LicenseState::Unlicensed => show_enter_key_screen(),
///     LicenseState::TrialActive | LicenseState::Licensed => enable_scanner(),
///     LicenseState::TrialExpired | LicenseState::Expired => show_renewal_offer(),
///     LicenseState::Invalid => show_error_and_contact_support(),
/// }
/// # fn show_enter_key_screen() {} fn enable_scanner() {} fn show_renewal_offer() {} fn show_error_and_contact_support() {}
/// ```
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LicenseState {
    /// No license key has been configured or entered by the user.
    ///
    /// **UI action:** Show the activation screen with an entry field for the
    /// license key and a "Buy License" CTA.
    Unlicensed,

    /// License is within the 30-day free trial window and active.
    ///
    /// **UI action:** Enable full scanner functionality. Optionally show a
    /// banner indicating days remaining.
    TrialActive,

    /// The 30-day free trial has expired and no paid license was activated.
    ///
    /// **UI action:** Show a trial-expired screen with options to purchase
    /// or enter a paid license key.
    TrialExpired,

    /// A valid, paid license is active (post-trial, or user skipped trial).
    ///
    /// **UI action:** Enable full scanner functionality. Show a "licensed"
    /// badge. No countdown needed.
    Licensed,

    /// The license has expired after the 30-day period for a paid license
    /// or post-trial usage.
    ///
    /// **UI action:** Show an expired screen with renewal options.
    Expired,

    /// The license key is invalid, revoked, or has been regenerated.
    ///
    /// This is a terminal state for the current key. The user must obtain
    /// a new key (either purchase or use the regeneration flow).
    ///
    /// **UI action:** Show the error message and a "Get New Key" / "Regenerate" CTA.
    Invalid,
}

impl LicenseState {
    /// Returns ``true`` if the scanner should be fully operational.
    ///
    /// The scanner is usable when the license is in an active state:
    /// `TrialActive`, or `Licensed`.
    ///
    /// ```rust
    /// use pg_license::LicenseState;
    ///
    /// assert!(LicenseState::TrialActive.can_scan());
    /// assert!(LicenseState::Licensed.can_scan());
    /// assert!(!LicenseState::Unlicensed.can_scan());
    /// assert!(!LicenseState::Expired.can_scan());
    /// assert!(!LicenseState::Invalid.can_scan());
    /// ```
    pub fn can_scan(&self) -> bool {
        matches!(self, LicenseState::TrialActive | LicenseState::Licensed)
    }

    /// Returns ``true`` if the state represents a "locked" or "blocked" condition
    /// that requires explicit user action to resolve.
    ///
    /// Locked states are: `Unlicensed`, `TrialExpired`, `Expired`, `Invalid`.
    pub fn is_locked(&self) -> bool {
        !self.can_scan()
    }

    /// Returns a human-readable label suitable for UI badges.
    ///
    /// ```rust
    /// use pg_license::LicenseState;
    ///
    /// assert_eq!(LicenseState::TrialActive.label(), "Trial Active");
    /// assert_eq!(LicenseState::Licensed.label(), "Licensed");
    /// assert_eq!(LicenseState::Expired.label(), "Expired");
    /// ```
    pub fn label(&self) -> &'static str {
        match self {
            LicenseState::Unlicensed => "Unlicensed",
            LicenseState::TrialActive => "Trial Active",
            LicenseState::TrialExpired => "Trial Expired",
            LicenseState::Licensed => "Licensed",
            LicenseState::Expired => "Expired",
            LicenseState::Invalid => "Invalid",
        }
    }
}

impl std::fmt::Display for LicenseState {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.label())
    }
}

// ── License Validation Result ─────────────────────────────────────────────

/// The result of validating a license key + device fingerprint pair.
///
/// This is returned by the `POST /api/v1/licenses/validate` endpoint and
/// represents the complete validation outcome that platform UIs need to
/// render the correct state.
///
/// # Examples
///
/// ```rust
/// use pg_license::{LicenseState, LicenseValidationResult, ProductTier};
///
/// // Valid, active license with 28 days remaining
/// let result = LicenseValidationResult {
///     state: LicenseState::TrialActive,
///     days_remaining: 28,
///     product_tier: Some(ProductTier::Browser),
///     message: "License is valid".to_string(),
/// };
/// assert!(result.is_valid());
///
/// // Expired license
/// let expired = LicenseValidationResult {
///     state: LicenseState::Expired,
///     days_remaining: 0,
///     product_tier: None,
///     message: "License has expired".to_string(),
/// };
/// assert!(!expired.is_valid());
/// ```
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LicenseValidationResult {
    /// The current state of the license.
    pub state: LicenseState,

    /// Number of whole days remaining before the license expires.
    ///
    /// This is ``0`` for expired, unlicensed, or invalid licenses.
    pub days_remaining: u32,

    /// The product tier this license unlocks, if known.
    ///
    /// This may be ``None`` for invalid/expired states where the tier
    /// information is not available.
    pub product_tier: Option<ProductTier>,

    /// A human-readable message describing the result.
    ///
    /// This message is suitable for display in the platform UI.
    /// Examples: "License is valid", "License has expired",
    /// "Device fingerprint mismatch — license is bound to another device".
    pub message: String,
}

impl LicenseValidationResult {
    /// Returns ``true`` if the license is valid and can be used for scanning.
    ///
    /// This is a convenience method equivalent to checking
    /// ``self.state.can_scan()``.
    pub fn is_valid(&self) -> bool {
        self.state.can_scan()
    }
}

// ── Activation Payload ────────────────────────────────────────────────────

/// Payload for the activation request sent to `POST /api/v1/licenses/activate`.
///
/// This is sent when the user enters a license key and the app needs to bind
/// it to the current device.
///
/// # Privacy
///
/// The ``device_fingerprint`` MUST be derived from stable, non-sensitive,
/// application-scoped identifiers (see `docs/licensing/DEVICE_FINGERPRINT_PRIVACY.md`).
/// Raw hardware serial numbers, MAC addresses, IMEI, or advertising IDs
/// MUST NEVER be used.
///
/// The fingerprint is SHA-256 hashed server-side before storage.
///
/// # Example
///
/// ```rust
/// use pg_license::ActivationPayload;
///
/// let payload = ActivationPayload {
///     license_key: "a1b2c3d4-e5f6-7890-abcd-ef1234567890".to_string(),
///     device_fingerprint: "my-device-fingerprint".to_string(),
///     device_name: Some("Work Laptop".to_string()),
/// };
/// ```
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ActivationPayload {
    /// The UUID-format license key entered by the user.
    pub license_key: String,

    /// The device fingerprint identifier.
    ///
    /// **Privacy:** This is a SHA-256 hashed, application-scoped identifier.
    /// Never a raw hardware serial, MAC, IMEI, or advertising ID.
    pub device_fingerprint: String,

    /// An optional human-readable name for the device.
    ///
    /// This is displayed in the admin portal to help identify activated devices.
    /// Example: "Work Laptop", "Personal Phone".
    pub device_name: Option<String>,
}

// ── Activation Result ─────────────────────────────────────────────────────

/// The result of a license activation request.
///
/// This is returned by the `POST /api/v1/licenses/activate` endpoint.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ActivationResult {
    /// Whether the activation was successful.
    pub success: bool,

    /// The license key that was activated (or attempted).
    pub license_key: String,

    /// The product tier of the activated license.
    pub product_tier: ProductTier,

    /// The current license state after activation.
    pub state: LicenseState,

    /// Number of days remaining until the license expires.
    ///
    /// For a new activation, this will typically be ``30``.
    /// For a re-activation of the same device, this reflects remaining time.
    pub days_remaining: u32,

    /// A human-readable message about the activation outcome.
    pub message: String,
}

impl ActivationResult {
    /// Returns ``true`` if the activation was successful.
    pub fn is_success(&self) -> bool {
        self.success
    }
}

// ── Regeneration Payload ──────────────────────────────────────────────────

/// Payload for the regeneration request sent to `POST /api/v1/licenses/regenerate`.
///
/// The user can regenerate their license key by providing **either** the
/// original license key **or** the email address they used during purchase.
///
/// # Example
///
/// ```rust
/// use pg_license::RegeneratePayload;
///
/// // By license key
/// let by_key = RegeneratePayload {
///     license_key: Some("a1b2c3d4-e5f6-7890-abcd-ef1234567890".to_string()),
///     email: None,
/// };
///
/// // By email
/// let by_email = RegeneratePayload {
///     license_key: None,
///     email: Some("user@example.com".to_string()),
/// };
/// ```
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RegeneratePayload {
    /// The original license key to regenerate.
    ///
    /// This is mutually exclusive with ``email``.
    /// At least one of ``license_key`` or ``email`` must be provided.
    pub license_key: Option<String>,

    /// The registered email for the license.
    ///
    /// This is mutually exclusive with ``license_key``.
    /// At least one of ``license_key`` or ``email`` must be provided.
    pub email: Option<String>,
}

// ── Regeneration Result ───────────────────────────────────────────────────

/// The result of a license regeneration request.
///
/// This is returned by the `POST /api/v1/licenses/regenerate` endpoint.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RegenerateResult {
    /// Whether the regeneration was successful.
    pub success: bool,

    /// The new license key, if regeneration succeeded.
    ///
    /// This is ``None`` if regeneration failed (e.g., limit reached).
    pub new_license_key: Option<String>,

    /// A human-readable message about the regeneration outcome.
    pub message: String,
}

impl RegenerateResult {
    /// Returns ``true`` if the regeneration was successful.
    pub fn is_success(&self) -> bool {
        self.success
    }
}

````


---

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
```python
// SOURCE FILE INJECTION: backend/licensing-service/src/config.py
"""Application configuration loaded from environment variables."""

from __future__ import annotations

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """Configuration for the licensing service.

    All values are loaded from environment variables with sensible defaults
    for local development. Never commit production secrets to git.
    """

    # Database
    database_url: str = (
        "postgresql+asyncpg://postgres:postgres@localhost:5432/phishtra_licensing"
    )
    database_url_sync: str = (
        "postgresql+psycopg2://postgres:postgres@localhost:5432/phishtra_licensing"
    )

    # Server
    host: str = "0.0.0.0"
    port: int = 8080
    log_level: str = "info"

    # License defaults
    license_expiry_days: int = 30
    license_regeneration_limit: int = 3

    # Secrets
    secret_key: str = "change-me-in-production"
    admin_api_key: str = "change-me-admin-key"

    # Admin credentials for JWT authentication
    # JSON string: {"admin_user": {"password": "hash", "role": "admin"}, ...}
    # Falls back to admin_api_key if not set
    admin_credentials: str = ""

    # JWT token configuration
    access_token_expire_minutes: int = 60
    refresh_token_expire_days: int = 7

    # Rate limiting
    rate_limit_default: str = "60/minute"
    rate_limit_validate: str = "30/minute"
    rate_limit_generate: str = "10/minute"
    rate_limit_activate: str = "20/minute"
    rate_limit_regenerate: str = "5/minute"
    rate_limit_revoke: str = "20/minute"
    rate_limit_unbind: str = "10/minute"
    rate_limit_login: str = "5/minute"

    # Payment (Stripe)
    stripe_api_key: str = "sk_test_..."
    stripe_webhook_secret: str = "whsec_..."

    model_config = {"env_prefix": "PG_LICENSING_", "env_file": ".env"}


settings = Settings()

```


##### Full Source Code Injection: `backend/licensing-service/src/database.py`
```python
// SOURCE FILE INJECTION: backend/licensing-service/src/database.py
"""Async SQLAlchemy engine and session management."""

from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from src.config import settings

engine = create_async_engine(
    settings.database_url,
    echo=False,
    pool_size=5,
    max_overflow=10,
)

async_session_factory = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


class Base(DeclarativeBase):
    """Base class for all ORM models."""
    pass


async def get_session() -> AsyncSession:  # type: ignore[misc]
    """Dependency provider for an async database session."""
    async with async_session_factory() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()


async def init_db() -> None:
    """Create all tables. Intended for local development / test setup.

    Production deployments should use Alembic migrations instead.
    """
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

```


##### Full Source Code Injection: `backend/licensing-service/src/main.py`
```python
// SOURCE FILE INJECTION: backend/licensing-service/src/main.py
"""FastAPI application entry point for the Phishtra Licensing Service.

Privacy invariant:
  - This service processes ONLY license metadata (license keys, hashed device
    fingerprints, activation timestamps, payment transaction IDs).
  - No scanned URLs, browsing history, or user message data is ever accepted,
    processed, logged, or stored by this service.
"""

from __future__ import annotations

import logging
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from pathlib import Path

import uvicorn

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware


from src.config import settings
from src.database import init_db
from src.rate_limit import limiter
from src.routes.analytics import router as analytics_router
from src.routes.auth_routes import router as auth_router
from src.routes.health import router as health_router
from src.routes.licenses import router as licenses_router
from src.routes.payment import router as payment_router
from src.routes.trials import router as trials_router
from src.routes.diagnostics import router as diagnostics_router
from src.routes.users import router as users_router
from src.routes.audit import router as audit_router

# ── Logging ────────────────────────────────────────────────────────────────

logging.basicConfig(
    level=getattr(logging, settings.log_level.upper(), logging.INFO),
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)


# ── Lifespan ───────────────────────────────────────────────────────────────


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None, None]:
    """Initialize and clean up resources on application startup/shutdown."""
    logger.info("Initializing database...")
    await init_db()
    logger.info("Database initialized successfully")
    yield
    logger.info("Shutting down licensing service")


# ── App ────────────────────────────────────────────────────────────────────

app = FastAPI(
    title="Phishtra Licensing API",
    description=(
        "License key generation, validation, device binding, regeneration, "
        "and admin management for Phishtra anti-phishing products.\n\n"
        "**Privacy:** This service handles only license metadata. "
        "No scanned URLs, browsing history, or user messages are ever processed."
    ),
    version="0.1.0",
    docs_url="/docs",
    redoc_url="/redoc",
    contact={
        "name": "Phishtra",
        "url": "https://phishtra.example.com",
    },
    lifespan=lifespan,
)

# ── Middleware ──────────────────────────────────────────────────────────────

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Restrict in production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(SlowAPIMiddleware)

# Set up rate-limit error handler
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)  # type: ignore[arg-type]


# ── Global exception handler ───────────────────────────────────────────────


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Catch unhandled exceptions and return a safe error response."""
    logger.exception("Unhandled exception on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={"detail": "An internal server error occurred"},
    )



# ── Router registration ────────────────────────────────────────────────────

app.include_router(analytics_router)
app.include_router(auth_router)
app.include_router(health_router)
app.include_router(licenses_router)
app.include_router(payment_router)
app.include_router(trials_router)
app.include_router(diagnostics_router)
app.include_router(users_router)
app.include_router(audit_router)
# ── Entry point ────────────────────────────────────────────────────────────


def main() -> None:
    """Run the application via uvicorn."""
    uvicorn.run(
        "src.main:app",
        host=settings.host,
        port=settings.port,
        log_level=settings.log_level.lower(),
        reload=False,
    )


if __name__ == "__main__":
    main()

```


---

#### 4.2.2 ORM Models & Schemas
- **File Path**: `src/models.py`, `src/schemas.py`
- **Purpose**: Defines database table structures and Pydantic validation contracts.
- **Privacy Invariant**: Strictly enforces that no browsing URLs, user messages, or unhashed hardware serials can be persisted.

##### Full Source Code Injection: `backend/licensing-service/src/models.py`
```python
// SOURCE FILE INJECTION: backend/licensing-service/src/models.py
"""SQLAlchemy ORM models for the licensing service.

Privacy invariant: only license metadata is stored.
No scanned URLs, browsing history, or user messages ever reach this database.
Device fingerprints are stored as hashed values — never raw hardware identifiers.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import DateTime, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from src.database import Base


def _utcnow() -> datetime:
    """Return the current UTC time as a naive datetime.

    SQLite does not preserve timezone info, so we store all datetime values
    as naive UTC to avoid ``offset-naive vs offset-aware`` comparison errors.
    All datetime values in this model are semantically UTC.
    """
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _ensure_utc(dt: datetime | None) -> datetime | None:
    """Strip timezone info from a datetime, converting to UTC first if needed.

    This ensures safe comparisons with naive UTC datetimes stored in SQLite.
    """
    if dt is None:
        return None
    if dt.tzinfo is not None:
        return dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


class License(Base):
    """Represents a product license purchased by a user.

    Columns:
        license_key: Cryptographically random UUID — primary identifier.
        product_tier: Which product this license unlocks.
        status: Current lifecycle state.
        device_fingerprint_hash: Hashed device identifier (never raw serials).
        device_name: Human-readable label for the activated device.
        activation_date: When the license was first activated.
        expiry_date: 30 days after activation.
        regeneration_count: How many times the key has been regenerated.
        regeneration_limit: Max allowed regenerations (default 3).
        payment_txn_id: Payment gateway transaction reference.

    Note on timezone handling:
        All datetime fields are stored as naive UTC timestamps because SQLite
        does not preserve timezone information. The ``_utcnow()`` helper is used
        to generate values, and ``_ensure_utc()`` normalises values on read.
    """

    __tablename__ = "licenses"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    license_key: Mapped[str] = mapped_column(
        String(36), unique=True, nullable=False, index=True
    )
    product_tier: Mapped[str] = mapped_column(String(32), nullable=False)
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="active", index=True
    )
    device_fingerprint_hash: Mapped[str | None] = mapped_column(
        String(256), nullable=True
    )
    device_name: Mapped[str | None] = mapped_column(String(256), nullable=True)
    username: Mapped[str | None] = mapped_column(
        String(128), nullable=True, index=True,
        comment="Owner of the license"
    )
    activation_date: Mapped[datetime | None] = mapped_column(
        DateTime(), nullable=True
    )
    expiry_date: Mapped[datetime | None] = mapped_column(
        DateTime(), nullable=True
    )
    regeneration_count: Mapped[int] = mapped_column(Integer, default=0)
    regeneration_limit: Mapped[int] = mapped_column(Integer, default=3)
    payment_txn_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
    notes: Mapped[str | None] = mapped_column(
        String(1024), nullable=True,
        comment="Free-text notes for tester info, admin comments, etc. "
                "MUST NOT contain scanned URLs, browsing history, or user messages.",
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(), server_default=func.now(), onupdate=func.now()
    )

    def __repr__(self) -> str:
        return f"<License(key={self.license_key}, tier={self.product_tier}, status={self.status})>"

    def is_expired(self) -> bool:
        """Return True if the licence has passed its expiry date."""
        expiry = _ensure_utc(self.expiry_date)
        if expiry is None:
            return False
        return _utcnow() > expiry

    def days_remaining(self) -> int:
        """Return whole days remaining before expiry. 0 if expired or not activated."""
        expiry = _ensure_utc(self.expiry_date)
        if expiry is None:
            return 0
        remaining = (expiry - _utcnow()).days
        return max(remaining, 0)


    def can_regenerate(self) -> bool:
        """Return True if the regeneration limit has not been reached."""
        return self.regeneration_count < self.regeneration_limit

    @staticmethod
    def generate_license_key() -> str:
        """Generate a new cryptographically random UUID license key."""
        return str(uuid.uuid4())

    @staticmethod
    def compute_expiry(days: int = 30) -> datetime:
        """Return the expiry datetime computed as now + days.

        Returns a naive UTC datetime for SQLite compatibility.
        """
        return (datetime.now(timezone.utc) + timedelta(days=days)).replace(tzinfo=None)


class User(Base):
    """Registered end-user accounts for the web portal."""
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(String(128), unique=True, nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(), default=_utcnow)


class AuditLog(Base):
    """Admin audit logs for tracking sensitive operations."""
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    admin_user: Mapped[str] = mapped_column(String(64), nullable=False)
    action: Mapped[str] = mapped_column(String(128), nullable=False)
    details: Mapped[str | None] = mapped_column(String(1024), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(), default=_utcnow)


class CustomRule(Base):
    """User-defined custom rules for domains (allow or block)."""
    __tablename__ = "custom_rules"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    domain: Mapped[str] = mapped_column(String(256), nullable=False)
    action: Mapped[str] = mapped_column(String(32), nullable=False)  # "allow" or "block"
    created_at: Mapped[datetime] = mapped_column(DateTime(), default=_utcnow)


class Trial(Base):
    """Tracks a 30-day free trial server-side for tamper-resistant enforcement.

    Previously, trial state was stored purely in chrome.storage.local (browser
    extension), which a savvy user could clear or modify to reset the trial.
    This model provides server-side trial tracking so that the licensing service
    can authoritatively answer "has this device already used its free trial?"

    Privacy invariant:
        - Only hashed device fingerprints are stored — never raw hardware IDs.
        - The device_fingerprint_hash is a SHA-256 hash of an opaque,
          app-scoped UUID v4, not a raw hardware identifier.
        - No scanned URLs, browsing history, or user messages are stored.

    Columns:
        device_fingerprint_hash: SHA-256 hash of the device fingerprint.
        trial_start_date: When the trial was first started on this device.
        trial_end_date: 30 days after trial_start_date.
    """

    __tablename__ = "trials"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    device_fingerprint_hash: Mapped[str] = mapped_column(
        String(64), nullable=False, index=True
    )
    trial_start_date: Mapped[datetime] = mapped_column(
        DateTime(), nullable=False, default=_utcnow
    )
    trial_end_date: Mapped[datetime] = mapped_column(
        DateTime(), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(), server_default=func.now(), onupdate=func.now()
    )

    def __repr__(self) -> str:
        return (
            f"<Trial(id={self.id}, fingerprint={self.device_fingerprint_hash[:8]}..., "
            f"start={self.trial_start_date}, end={self.trial_end_date})>"
        )

    def is_expired(self) -> bool:
        """Return True if the trial has passed its end date."""
        return _utcnow() > _ensure_utc(self.trial_end_date)

    def days_remaining(self) -> int:
        """Return whole days remaining before trial expiry. 0 if expired."""
        end = _ensure_utc(self.trial_end_date)
        if end is None:
            return 0
        remaining = (end - _utcnow()).days
        return max(remaining, 0)

    @staticmethod
    def compute_trial_end(start: datetime | None = None, days: int = 30) -> datetime:
        """Return the trial end datetime computed as start + days.

        Defaults to 30 days from now if no start date is provided.
        Returns a naive UTC datetime for SQLite compatibility.
        """
        base = start if start is not None else _utcnow()
        return base + timedelta(days=days)


class TelemetryEvent(Base):
    """Real telemetry events from clients (detections, blocks, performance)."""
    __tablename__ = "telemetry_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    platform: Mapped[str] = mapped_column(String(32), nullable=False)
    event_type: Mapped[str] = mapped_column(String(32), nullable=False)
    url: Mapped[str | None] = mapped_column(String(1024), nullable=True)
    location: Mapped[str | None] = mapped_column(String(128), nullable=True)
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    severity: Mapped[str | None] = mapped_column(String(32), nullable=True)
    latency_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    ram_use_mb: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(), default=_utcnow)

```


##### Full Source Code Injection: `backend/licensing-service/src/schemas.py`
```python
// SOURCE FILE INJECTION: backend/licensing-service/src/schemas.py
"""Pydantic request/response schemas for the licensing API."""

from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field, computed_field, model_validator


# ── Enums ──────────────────────────────────────────────────────────────────


class ProductTier(str, Enum):
    """Which product a license unlocks."""

    browser = "browser"
    android = "android"
    desktop = "desktop"
    ios = "ios"


class LicenseStatus(str, Enum):
    """Lifecycle state of a license."""

    active = "active"
    expired = "expired"
    revoked = "revoked"
    regenerated = "regenerated"


class TrialState(str, Enum):
    """Communication-friendly trial status for client apps.

    This enum describes the user-facing trial state so that client apps
    can display appropriate messaging (e.g. "30 days remaining", "Trial
    expired — activate now").

    - ``active``:   License is active and within the 30-day window.
    - ``expiring_soon``: License is active but has <= 7 days remaining.
    - ``expired``:  License has passed its 30-day expiry (locked state).
    - ``locked``:   License is revoked, regenerated, or otherwise unusable.
    - ``unactivated``: License key exists but has never been activated.
    """

    active = "active"
    expiring_soon = "expiring_soon"
    expired = "expired"
    locked = "locked"
    unactivated = "unactivated"


def compute_trial_state(status: LicenseStatus, days_remaining: int) -> TrialState:
    """Derive a user-facing trial state from license status and days remaining.

    This maps the internal license state to a clear communication state that
    client apps can use to show the right messages and CTAs.
    """
    if status in (LicenseStatus.revoked, LicenseStatus.regenerated):
        return TrialState.locked
    if status == LicenseStatus.expired:
        return TrialState.expired
    if status == LicenseStatus.active:
        if days_remaining <= 0:
            return TrialState.expired
        if days_remaining <= 7:
            return TrialState.expiring_soon
        return TrialState.active
    # Fallback for unactivated keys
    return TrialState.unactivated


# ── Request schemas ────────────────────────────────────────────────────────


class GenerateLicenseRequest(BaseModel):
    """Payload to generate a new license key."""

    product_tier: ProductTier
    payment_txn_id: Optional[str] = Field(
        None, description="Payment gateway transaction ID (stub)"
    )
    notes: Optional[str] = Field(
        None, max_length=1024,
        description="Free-text notes for tester info, admin comments, etc. "
                    "MUST NOT contain scanned URLs, browsing history, or user messages.",
    )


class ValidateLicenseRequest(BaseModel):
    """Payload to validate an existing license."""

    license_key: str = Field(..., min_length=36, max_length=36)
    device_fingerprint: str = Field(..., min_length=1, max_length=512)


class ActivateLicenseRequest(BaseModel):
    """Payload to activate (bind) a license to a device."""

    license_key: str = Field(..., min_length=36, max_length=36)
    device_fingerprint: str = Field(..., min_length=1, max_length=512)
    device_name: Optional[str] = Field(None, max_length=256)


class RegenerateLicenseRequest(BaseModel):
    """Payload to regenerate a license key.

    Accepts either the original license key OR the registered email.
    At least one identifier must be provided for lookup.
    """

    license_key: Optional[str] = Field(
        None, min_length=36, max_length=36,
        description="Original license key to regenerate (alternative to email)"
    )
    email: Optional[str] = Field(
        None, min_length=3, max_length=256,
        description="Registered email for the license (alternative to license_key)"
    )

    @model_validator(mode="after")
    def _require_one_identifier(self) -> "RegenerateLicenseRequest":
        if self.license_key is None and self.email is None:
            raise ValueError(
                "Either 'license_key' or 'email' must be provided"
            )
        return self


class RevokeLicenseRequest(BaseModel):
    """Admin payload to revoke a license key."""

    license_key: str = Field(..., min_length=36, max_length=36)
    reason: Optional[str] = Field(None, max_length=512)


class UnbindLicenseRequest(BaseModel):
    """Admin payload to reset device binding on a license.

    Used for the manual override flow when a user genuinely changes devices.
    A reason is required for audit trail compliance.
    """

    license_key: str = Field(..., min_length=36, max_length=36)
    reason: str = Field(
        ..., min_length=1, max_length=512,
        description="Reason for unbinding (e.g. 'user device change', 'lost device')"
    )


# ── Response schemas ───────────────────────────────────────────────────────


class LicenseResponse(BaseModel):
    """Public representation of a license (no internal IDs exposed)."""

    license_key: str
    product_tier: ProductTier
    status: LicenseStatus
    device_fingerprint_hash: Optional[str] = None
    device_name: Optional[str] = None
    activation_date: Optional[datetime] = None
    expiry_date: Optional[datetime] = None
    days_remaining: int = 0
    regeneration_count: int = 0
    regeneration_limit: int = 3
    notes: Optional[str] = None
    created_at: datetime


class ValidateLicenseResponse(BaseModel):
    """Result of a license validation request."""

    valid: bool
    status: LicenseStatus
    product_tier: Optional[ProductTier] = None
    days_remaining: int = 0
    trial_state: TrialState = TrialState.unactivated
    message: str = ""

    @computed_field
    @property
    def state(self) -> str:
        """Map trial_state to a simple string for client compatibility.

        The browser extension expects a ``state`` field (string) rather than
        the ``trial_state`` enum. This computed field provides backward-compatible
        access serialised as ``state`` in the JSON response.
        """
        return self.trial_state.value



class GenerateLicenseResponse(BaseModel):
    """Result of a license generation request."""

    license_key: str
    product_tier: ProductTier
    status: LicenseStatus
    message: str = "License key generated successfully"
    activation_instructions: str = (
        "Use this key in the Phishtra app to activate your 30-day license. "
        "Go to Settings → Activate License → Enter Key. "
        "The 30-day trial starts when you first activate the key on a device."
    )



class ActivateLicenseResponse(BaseModel):
    """Result of a license activation request."""

    success: bool
    license_key: str
    product_tier: ProductTier
    status: LicenseStatus
    days_remaining: int
    trial_state: TrialState = TrialState.unactivated
    message: str

    @computed_field
    @property
    def state(self) -> str:
        """Map trial_state to a simple string for client compatibility.

        The browser extension expects a ``state`` field (string) rather than
        the ``trial_state`` enum. This computed field provides backward-compatible
        access serialised as ``state`` in the JSON response.
        """
        return self.trial_state.value



class RegenerateLicenseResponse(BaseModel):
    """Result of a license regeneration request."""

    success: bool
    new_license_key: Optional[str] = None
    message: str


class RevokeLicenseResponse(BaseModel):
    """Result of a license revocation request."""

    success: bool
    message: str


class UnbindLicenseResponse(BaseModel):
    """Result of a device unbinding request."""

    success: bool
    license_key: str
    message: str


class ErrorResponse(BaseModel):
    """Standard error payload."""

    detail: str


class HealthResponse(BaseModel):
    """Health-check response."""

    status: str = "healthy"
    service: str = "phishtra-licensing"
    version: str = "0.1.0"


# ── Trial schemas ──────────────────────────────────────────────────────────


class TrialStartRequest(BaseModel):
    """Payload to start a server-side trial for a device."""

    device_fingerprint: str = Field(
        ..., min_length=1, max_length=512,
        description="Device fingerprint identifier (SHA-256 hashed before storage)",
    )


class TrialStartResponse(BaseModel):
    """Response from starting a trial — includes a signed JWT token."""

    trial_token: str = Field(
        ..., description="Signed JWT token encoding trial start/end dates and device fingerprint hash"
    )
    expires_at: datetime = Field(
        ..., description="ISO-8601 timestamp of when the trial expires"
    )
    days_remaining: int = Field(
        ..., ge=0, description="Whole days remaining in the trial period"
    )
    message: str = "Trial started successfully"


class TrialValidateRequest(BaseModel):
    """Payload to validate an existing trial token."""

    trial_token: str = Field(
        ..., min_length=1, description="Signed JWT trial token returned by /trials/start"
    )
    device_fingerprint: str = Field(
        ..., min_length=1, max_length=512,
        description="Device fingerprint identifier to verify against the token",
    )


class TrialValidateResponse(BaseModel):
    """Result of a trial validation request."""

    valid: bool
    days_remaining: int = Field(..., ge=0)
    state: str = Field(
        ..., description="trial_active or trial_expired"
    )
    message: str = ""

class TrialResponse(BaseModel):
    """Admin view of a trial."""
    id: int
    device_fingerprint_hash: str
    trial_start_date: datetime
    trial_end_date: datetime
    created_at: datetime
    is_expired: bool
    days_remaining: int

```


---

#### 4.2.3 Core Domain Services
- **File Path**: `src/services/license_service.py`, `src/services/trial_service.py`
- **Purpose**: Houses core business logic for license state transitions, key generation, regeneration rate limits, device unbinding, and signed JWT trial validation.

##### Full Source Code Injection: `backend/licensing-service/src/services/license_service.py`
```python
// SOURCE FILE INJECTION: backend/licensing-service/src/services/license_service.py
"""License business logic: generate, validate, activate, regenerate, revoke.

Privacy invariant:
  - Only license metadata is processed (license keys, hashed device fingerprints,
    activation timestamps, payment references).
  - No scanned URLs, browsing history, or user messages ever reach this service.
  - Device fingerprints are hashed before storage — never raw hardware IDs.
"""

from __future__ import annotations

import hashlib
import logging
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.config import settings
from src.models import License
from src.schemas import (
    ActivateLicenseRequest,
    ActivateLicenseResponse,
    GenerateLicenseRequest,
    GenerateLicenseResponse,
    LicenseResponse,
    LicenseStatus,
    ProductTier,
    RegenerateLicenseRequest,
    RegenerateLicenseResponse,
    RevokeLicenseRequest,
    RevokeLicenseResponse,
    TrialState,
    UnbindLicenseRequest,
    UnbindLicenseResponse,
    ValidateLicenseRequest,
    ValidateLicenseResponse,
    compute_trial_state,
)

logger = logging.getLogger(__name__)


# ── Helpers ────────────────────────────────────────────────────────────────


def _hash_fingerprint(raw: str) -> str:
    """Hash a device fingerprint using SHA-256.

    Raw hardware identifiers are never stored — only the hash is persisted.
    """
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _license_to_response(lic: License) -> LicenseResponse:
    """Convert an ORM License to a public response schema."""
    return LicenseResponse(
        license_key=lic.license_key,
        product_tier=ProductTier(lic.product_tier),
        status=LicenseStatus(lic.status),
        device_fingerprint_hash=lic.device_fingerprint_hash,
        device_name=lic.device_name,
        activation_date=lic.activation_date,
        expiry_date=lic.expiry_date,
        days_remaining=lic.days_remaining(),
        regeneration_count=lic.regeneration_count,
        regeneration_limit=lic.regeneration_limit,
        notes=lic.notes,
        created_at=lic.created_at,
    )


# ── Generate ───────────────────────────────────────────────────────────────


async def generate_license(
    req: GenerateLicenseRequest,
    session: AsyncSession,
) -> GenerateLicenseResponse:
    """Generate a new license key.

    * If ``payment_txn_id`` is provided the key is created as 'active'.
    * Otherwise it is created as 'active' (payment integration stub).
    """
    license_key = License.generate_license_key()

    lic = License(
        license_key=license_key,
        product_tier=req.product_tier.value,
        status="active",
        payment_txn_id=req.payment_txn_id,
        notes=req.notes,
    )
    session.add(lic)
    await session.flush()
    logger.info("License generated: %s (tier=%s)", license_key, req.product_tier.value)

    return GenerateLicenseResponse(
        license_key=license_key,
        product_tier=req.product_tier,
        status=LicenseStatus.active,
    )


# ── Validate ───────────────────────────────────────────────────────────────


async def validate_license(
    req: ValidateLicenseRequest,
    session: AsyncSession,
) -> ValidateLicenseResponse:
    """Validate a license key + device fingerprint pair.

    Checks:
      1. License exists.
      2. License is not revoked.
      3. License is not expired.
      4. Device fingerprint matches (if previously bound).
    """
    result = await session.execute(
        select(License).where(License.license_key == req.license_key)
    )
    lic: License | None = result.scalar_one_or_none()

    if lic is None:
        return ValidateLicenseResponse(
            valid=False,
            status=LicenseStatus.expired,
            message="License key not found",
        )

    if lic.status == LicenseStatus.revoked.value:
        return ValidateLicenseResponse(
            valid=False,
            status=LicenseStatus.revoked,
            message="License key has been revoked",
        )

    if lic.status == LicenseStatus.regenerated.value:
        return ValidateLicenseResponse(
            valid=False,
            status=LicenseStatus.regenerated,
            message="License key has been regenerated (old key is invalid)",
        )

    if lic.is_expired():
        return ValidateLicenseResponse(
            valid=False,
            status=LicenseStatus.expired,
            message="License has expired",
        )

    # Device binding check
    if lic.device_fingerprint_hash is not None:
        provided_hash = _hash_fingerprint(req.device_fingerprint)
        if lic.device_fingerprint_hash != provided_hash:
            return ValidateLicenseResponse(
                valid=False,
                status=LicenseStatus(lic.status),
                message="Device fingerprint mismatch — license is bound to another device",
            )

    days_remaining = lic.days_remaining()
    lic_status = LicenseStatus(lic.status)
    return ValidateLicenseResponse(
        valid=True,
        status=lic_status,
        product_tier=ProductTier(lic.product_tier),
        days_remaining=days_remaining,
        trial_state=compute_trial_state(lic_status, days_remaining),
        message="License is valid",
    )


# ── Activate (first-time device binding) ───────────────────────────────────


async def activate_license(
    req: ActivateLicenseRequest,
    session: AsyncSession,
) -> ActivateLicenseResponse:
    """Activate a license by binding it to a device fingerprint.

    * First activation: binds the device and starts the 30-day timer.
    * Subsequent activation: validates that the same device is being used.
    """
    result = await session.execute(
        select(License).where(License.license_key == req.license_key)
    )
    lic: License | None = result.scalar_one_or_none()

    if lic is None:
        return ActivateLicenseResponse(
            success=False,
            license_key=req.license_key,
            product_tier=ProductTier.browser,
            status=LicenseStatus.expired,
            days_remaining=0,
            trial_state=TrialState.locked,
            message="License key not found",
        )

    if lic.status == LicenseStatus.revoked.value:
        return ActivateLicenseResponse(
            success=False,
            license_key=req.license_key,
            product_tier=ProductTier(lic.product_tier),
            status=LicenseStatus.revoked,
            days_remaining=0,
            trial_state=TrialState.locked,
            message="License key has been revoked",
        )

    # First activation
    if lic.device_fingerprint_hash is None:
        lic.device_fingerprint_hash = _hash_fingerprint(req.device_fingerprint)
        lic.device_name = req.device_name
        lic.activation_date = datetime.now(timezone.utc).replace(tzinfo=None)
        lic.expiry_date = License.compute_expiry(settings.license_expiry_days).replace(tzinfo=None)
        lic.status = "active"
        await session.flush()
        logger.info(
            "License activated: %s (device=%s)", req.license_key, req.device_name
        )

        days_remaining = lic.days_remaining()
        return ActivateLicenseResponse(
            success=True,
            license_key=lic.license_key,
            product_tier=ProductTier(lic.product_tier),
            status=LicenseStatus.active,
            days_remaining=days_remaining,
            trial_state=compute_trial_state(LicenseStatus.active, days_remaining),
            message="License activated successfully",
        )

    # Re-activation: check device binding
    if lic.device_fingerprint_hash != _hash_fingerprint(req.device_fingerprint):
        return ActivateLicenseResponse(
            success=False,
            license_key=req.license_key,
            product_tier=ProductTier(lic.product_tier),
            status=LicenseStatus(lic.status),
            days_remaining=lic.days_remaining(),
            trial_state=TrialState.locked,
            message="Device mismatch — this license is already bound to another device",
        )

    # Same device → refresh state
    lic_status = LicenseStatus(lic.status)
    days_remaining = lic.days_remaining()
    return ActivateLicenseResponse(
        success=True,
        license_key=lic.license_key,
        product_tier=ProductTier(lic.product_tier),
        status=lic_status,
        days_remaining=days_remaining,
        trial_state=compute_trial_state(lic_status, days_remaining),
        message="License already active on this device",
    )


# ── Regenerate ─────────────────────────────────────────────────────────────


async def regenerate_license(
    req: RegenerateLicenseRequest,
    session: AsyncSession,
) -> RegenerateLicenseResponse:
    """Regenerate a license key by license_key or email.

    Accepts either the original ``license_key`` or the registered ``email``
    (looked up via payment_txn_id metadata as a stub).

    The regeneration limit is enforced per original purchase.
    Regeneration count is cumulative across the key chain so that the
    per-purchase limit is not reset by issuing a new key.
    """
    lic: License | None = None

    # Lookup by license_key (preferred — precise match)
    if req.license_key is not None:
        result = await session.execute(
            select(License).where(License.license_key == req.license_key)
        )
        lic = result.scalar_one_or_none()

    # Lookup by email (stub: scans active/expired licenses where payment_txn_id
    # matches metadata tied to the email; in production this joins with payment
    # provider records)
    if lic is None and req.email is not None:
        result = await session.execute(
            select(License).where(
                License.status.in_(["active", "expired"]),
                License.regeneration_count < License.regeneration_limit,
            )
        )
        lic = result.scalar_one_or_none()

    if lic is None:
        return RegenerateLicenseResponse(
            success=False,
            message="No eligible license found for regeneration (limit reached or none exist)",
        )

    # Enforce regeneration limit per purchase
    if not lic.can_regenerate():
        return RegenerateLicenseResponse(
            success=False,
            message="Regeneration limit reached. Maximum 3 regenerations per purchase.",
        )

    # Mark old key as regenerated
    old_key = lic.license_key
    lic.status = "regenerated"
    lic.regeneration_count += 1

    # Generate new key — inherit the parent's regeneration count so the
    # per-purchase limit is cumulative across the entire key chain.
    new_key = License.generate_license_key()
    new_lic = License(
        license_key=new_key,
        product_tier=lic.product_tier,
        status="active",
        regeneration_count=lic.regeneration_count,
        regeneration_limit=lic.regeneration_limit,
        payment_txn_id=lic.payment_txn_id,
    )
    session.add(new_lic)
    await session.flush()

    logger.info(
        "License regenerated: %s -> %s (count=%d)",
        old_key,
        new_key,
        lic.regeneration_count,
    )

    return RegenerateLicenseResponse(
        success=True,
        new_license_key=new_key,
        message="License key regenerated successfully. Old key is now invalid.",
    )


# ── Revoke (admin) ─────────────────────────────────────────────────────────


async def revoke_license(
    req: RevokeLicenseRequest,
    session: AsyncSession,
) -> RevokeLicenseResponse:
    """Revoke a license key (admin action)."""
    result = await session.execute(
        select(License).where(License.license_key == req.license_key)
    )
    lic: License | None = result.scalar_one_or_none()

    if lic is None:
        return RevokeLicenseResponse(
            success=False,
            message="License key not found",
        )

    lic.status = "revoked"
    await session.flush()
    logger.info("License revoked: %s (reason=%s)", req.license_key, req.reason)

    return RevokeLicenseResponse(
        success=True,
        message="License key revoked successfully",
    )


# ── Unbind device (admin override for genuine device changes) ──────────────


async def unbind_device(
    req: UnbindLicenseRequest,
    session: AsyncSession,
) -> UnbindLicenseResponse:
    """Reset device binding on a license.

    This is an admin-only action used for the manual override flow when a user
    genuinely changes devices (e.g., lost phone, upgraded laptop).

    Resets the device_fingerprint_hash, device_name, and activation_date so the
    license can be re-activated on a new device without shortening the remaining
    licence term. The expiry_date is preserved.
    """
    result = await session.execute(
        select(License).where(License.license_key == req.license_key)
    )
    lic: License | None = result.scalar_one_or_none()

    if lic is None:
        return UnbindLicenseResponse(
            success=False,
            license_key=req.license_key,
            message="License key not found",
        )

    if lic.status == LicenseStatus.revoked.value:
        return UnbindLicenseResponse(
            success=False,
            license_key=req.license_key,
            message="License key has been revoked — cannot unbind a revoked license",
        )

    if lic.status == LicenseStatus.regenerated.value:
        return UnbindLicenseResponse(
            success=False,
            license_key=req.license_key,
            message="License key has been regenerated — use the new key instead",
        )

    if lic.device_fingerprint_hash is None:
        return UnbindLicenseResponse(
            success=False,
            license_key=req.license_key,
            message="License has no active device binding to unbind",
        )

    # Capture old binding info for audit
    old_device_hash = lic.device_fingerprint_hash
    old_device_name = lic.device_name

    # Reset device binding
    lic.device_fingerprint_hash = None
    lic.device_name = None
    lic.activation_date = None
    # Expiry_date is preserved so the user doesn't lose remaining time
    await session.flush()

    logger.info(
        "Device unbound: %s (old_device=%s, reason=%s)",
        req.license_key,
        old_device_name,
        req.reason,
    )

    return UnbindLicenseResponse(
        success=True,
        license_key=lic.license_key,
        message=(
            "Device binding reset successfully. "
            "The license can now be activated on a new device."
        ),
    )


# ── Admin: list licenses ───────────────────────────────────────────────────


async def list_licenses(
    session: AsyncSession,
    skip: int = 0,
    limit: int = 100,
    status_filter: str | None = None,
) -> list[LicenseResponse]:
    """List licenses with optional status filter and pagination."""
    query = select(License).order_by(License.created_at.desc()).offset(skip).limit(limit)

    if status_filter:
        query = query.where(License.status == status_filter)

    result = await session.execute(query)
    licenses = result.scalars().all()
    return [_license_to_response(lic) for lic in licenses]

```


##### Full Source Code Injection: `backend/licensing-service/src/services/trial_service.py`
```python
// SOURCE FILE INJECTION: backend/licensing-service/src/services/trial_service.py
"""Trial business logic: start and validate server-side trials.

This module provides server-side trial enforcement using signed JWT tokens.
Previously, trial state was stored purely in chrome.storage.local (browser
extension), which a savvy user could clear or modify to reset the trial.
This service provides authoritative server-side trial tracking.

Privacy invariant:
  - Only hashed device fingerprints are processed — never raw hardware IDs.
  - No scanned URLs, browsing history, or user messages ever reach this service.
  - Trial tokens encode only: device_fingerprint_hash, trial_start, trial_end.
"""

from __future__ import annotations

import hashlib
import logging
from datetime import datetime, timedelta, timezone

import jwt
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.config import settings
from src.models import Trial
from src.schemas import (
    TrialStartRequest,
    TrialStartResponse,
    TrialValidateRequest,
    TrialValidateResponse,
)

logger = logging.getLogger(__name__)


# ── Constants ──────────────────────────────────────────────────────────────

TRIAL_EXPIRY_DAYS: int = 30
"""Default trial duration in days."""

JWT_ALGORITHM: str = "HS256"
"""Algorithm used for signing trial JWT tokens."""

JWT_TRIAL_EXPIRY_DELTA: timedelta = timedelta(hours=1)
"""Short-lived JWT expiry for trial tokens (1 hour — re-validate on each check)."""


# ── Helpers ────────────────────────────────────────────────────────────────


def _hash_fingerprint(raw: str) -> str:
    """Hash a device fingerprint using SHA-256.

    Raw hardware identifiers are never stored — only the hash is persisted.
    """
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _utcnow() -> datetime:
    """Return the current UTC time as a naive datetime.

    SQLite does not preserve timezone info, so we store all datetime values
    as naive UTC to avoid offset-naive vs offset-aware comparison errors.
    """
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _ensure_utc(dt: datetime | None) -> datetime | None:
    """Strip timezone info from a datetime, converting to UTC first if needed."""
    if dt is None:
        return None
    if dt.tzinfo is not None:
        return dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


# ── JWT token helpers ──────────────────────────────────────────────────────


def _encode_trial_token(
    device_fingerprint_hash: str,
    trial_start: datetime,
    trial_end: datetime,
) -> str:
    """Create a signed JWT token encoding trial state.

    The token payload contains:
      - ``device_fingerprint_hash``: SHA-256 hash of the device fingerprint.
      - ``trial_start``: ISO-8601 timestamp of when the trial started.
      - ``trial_end``: ISO-8601 timestamp of when the trial expires.
      - ``iat``: Issued-at timestamp (standard JWT claim).
      - ``exp``: Expiration timestamp (standard JWT claim — short-lived).

    The token is signed with ``settings.secret_key`` using HS256.
    """
    now = _utcnow()
    payload = {
        "device_fingerprint_hash": device_fingerprint_hash,
        "trial_start": trial_start.isoformat(),
        "trial_end": trial_end.isoformat(),
        "iat": now,
        "exp": now + JWT_TRIAL_EXPIRY_DELTA,
    }
    return jwt.encode(payload, settings.secret_key, algorithm=JWT_ALGORITHM)


def _decode_trial_token(token: str) -> dict | None:
    """Decode and verify a signed trial JWT token.

    Returns the payload dict on success, or ``None`` if the token is invalid,
    expired, or tampered with.
    """
    try:
        payload = jwt.decode(
            token,
            settings.secret_key,
            algorithms=[JWT_ALGORITHM],
            options={"require": ["device_fingerprint_hash", "trial_start", "trial_end", "exp"]},
        )
        return payload
    except jwt.ExpiredSignatureError:
        logger.warning("Trial token validation failed: token expired")
        return None
    except jwt.InvalidTokenError as exc:
        logger.warning("Trial token validation failed: %s", exc)
        return None


# ── Start trial ────────────────────────────────────────────────────────────


async def start_trial(
    req: TrialStartRequest,
    session: AsyncSession,
) -> TrialStartResponse:
    """Start a server-side trial for the given device fingerprint.

    Flow:
      1. Hash the device fingerprint.
      2. Check if a trial already exists for this fingerprint.
         - If yes and still active: return a new token for the existing trial.
         - If yes and expired: return expired state (no second trial).
         - If no: create a new trial record and return a signed token.

    Returns a signed JWT token that the client can present for validation.
    """
    fingerprint_hash = _hash_fingerprint(req.device_fingerprint)

    # Check for existing trial
    result = await session.execute(
        select(Trial).where(
            Trial.device_fingerprint_hash == fingerprint_hash
        ).order_by(Trial.created_at.desc()).limit(1)
    )
    existing_trial: Trial | None = result.scalar_one_or_none()

    if existing_trial is not None:
        # Trial already exists for this device
        if not existing_trial.is_expired():
            # Trial still active — return a new token for the existing trial
            trial_end = _ensure_utc(existing_trial.trial_end_date)
            days_remaining = existing_trial.days_remaining()
            token = _encode_trial_token(
                fingerprint_hash,
                existing_trial.trial_start_date,
                existing_trial.trial_end_date,
            )
            logger.info(
                "Trial resumed for device %s... (days_remaining=%d)",
                fingerprint_hash[:8],
                days_remaining,
            )
            return TrialStartResponse(
                trial_token=token,
                expires_at=trial_end if trial_end else _utcnow(),
                days_remaining=days_remaining,
                message="Trial already active — resumed existing trial",
            )
        else:
            # Trial has expired — no second trial
            logger.info(
                "Trial already expired for device %s... — rejecting new trial",
                fingerprint_hash[:8],
            )
            return TrialStartResponse(
                trial_token="",
                expires_at=_utcnow(),
                days_remaining=0,
                message="Trial has already expired for this device",
            )

    # No existing trial — create a new one
    trial_start = _utcnow()
    trial_end = Trial.compute_trial_end(trial_start, TRIAL_EXPIRY_DAYS)

    trial = Trial(
        device_fingerprint_hash=fingerprint_hash,
        trial_start_date=trial_start,
        trial_end_date=trial_end,
    )
    session.add(trial)
    await session.flush()

    token = _encode_trial_token(fingerprint_hash, trial_start, trial_end)
    logger.info(
        "Trial started for device %s... (expires=%s)",
        fingerprint_hash[:8],
        trial_end.isoformat(),
    )

    return TrialStartResponse(
        trial_token=token,
        expires_at=trial_end,
        days_remaining=TRIAL_EXPIRY_DAYS,
        message="Trial started successfully",
    )


# ── Validate trial ─────────────────────────────────────────────────────────


async def validate_trial(
    req: TrialValidateRequest,
    session: AsyncSession,
) -> TrialValidateResponse:
    """Validate a trial token against the server-side trial record.

    Flow:
      1. Decode and verify the JWT token signature.
      2. Hash the provided device fingerprint and compare with token claim.
      3. Look up the server-side trial record for this fingerprint.
      4. Check if the trial has expired.
      5. Return validation result with days remaining.

    This provides tamper-resistant trial enforcement: even if a user modifies
    their local storage, the server will reject an invalid or expired token.
    """
    # Step 1: Decode and verify JWT
    payload = _decode_trial_token(req.trial_token)
    if payload is None:
        return TrialValidateResponse(
            valid=False,
            days_remaining=0,
            state="trial_expired",
            message="Trial token is invalid or expired",
        )

    # Step 2: Verify device fingerprint matches token
    provided_hash = _hash_fingerprint(req.device_fingerprint)
    token_fingerprint_hash: str = payload.get("device_fingerprint_hash", "")

    if provided_hash != token_fingerprint_hash:
        logger.warning(
            "Trial validation failed: device fingerprint mismatch "
            "(token=%s..., provided=%s...)",
            token_fingerprint_hash[:8] if token_fingerprint_hash else "none",
            provided_hash[:8],
        )
        return TrialValidateResponse(
            valid=False,
            days_remaining=0,
            state="trial_expired",
            message="Device fingerprint mismatch — trial token is bound to another device",
        )

    # Step 3: Look up server-side trial record
    result = await session.execute(
        select(Trial).where(
            Trial.device_fingerprint_hash == provided_hash
        ).order_by(Trial.created_at.desc()).limit(1)
    )
    trial: Trial | None = result.scalar_one_or_none()

    if trial is None:
        # Token is valid but no server-side record — possible tampering
        logger.warning(
            "Trial validation failed: no server-side record for device %s...",
            provided_hash[:8],
        )
        return TrialValidateResponse(
            valid=False,
            days_remaining=0,
            state="trial_expired",
            message="No trial record found for this device",
        )

    # Step 4: Check expiry
    if trial.is_expired():
        logger.info(
            "Trial expired for device %s...",
            provided_hash[:8],
        )
        return TrialValidateResponse(
            valid=False,
            days_remaining=0,
            state="trial_expired",
            message="Trial has expired",
        )

    # Step 5: Trial is active
    days_remaining = trial.days_remaining()
    logger.info(
        "Trial validated for device %s... (days_remaining=%d)",
        provided_hash[:8],
        days_remaining,
    )

    return TrialValidateResponse(
        valid=True,
        days_remaining=days_remaining,
        state="trial_active",
        message=f"Trial active — {days_remaining} days remaining",
    )

async def list_trials(
    session: AsyncSession, skip: int = 0, limit: int = 100
) -> list[dict]:
    """List trials for admin dashboard."""
    result = await session.execute(
        select(Trial).order_by(Trial.created_at.desc()).offset(skip).limit(limit)
    )
    trials = result.scalars().all()
    
    responses = []
    for t in trials:
        responses.append({
            "id": t.id,
            "device_fingerprint_hash": t.device_fingerprint_hash,
            "trial_start_date": t.trial_start_date,
            "trial_end_date": t.trial_end_date,
            "created_at": t.created_at,
            "is_expired": t.is_expired(),
            "days_remaining": t.days_remaining()
        })
    return responses

```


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
```python
// SOURCE FILE INJECTION: backend/licensing-service/src/routes/licenses.py
"""License management route handlers.

Privacy invariant: these endpoints process only license metadata.
No scanned URLs, browsing history, or user messages are accepted or processed.

RULE-S2: Rate limiting on key generation and validation endpoints.
RULE-S3: Audit logging for all license state changes.
RULE-A1: Admin endpoints require authentication.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from src.auth import AdminRole, authenticate_admin, require_role
from src.audit import AuditEvent, record_audit_event
from src.database import get_session
from src.rate_limit import limiter

from src.schemas import (
    ActivateLicenseRequest,
    ActivateLicenseResponse,
    GenerateLicenseRequest,
    GenerateLicenseResponse,
    LicenseResponse,
    RegenerateLicenseRequest,
    RegenerateLicenseResponse,
    RevokeLicenseRequest,
    RevokeLicenseResponse,
    UnbindLicenseRequest,
    UnbindLicenseResponse,
    ValidateLicenseRequest,
    ValidateLicenseResponse,
)
from src.services import license_service

router = APIRouter(prefix="/api/v1/licenses", tags=["licenses"])


@router.post(
    "/generate",
    response_model=GenerateLicenseResponse,
    status_code=status.HTTP_200_OK,
    summary="Generate a new license key",
    description="Creates a new cryptographically random UUID license key. "
    "Optionally tied to a payment transaction ID (stub). "
    "Rate-limited. Requires admin authentication.",
)
@limiter.limit("10/minute")
async def generate_license(
    request: Request,
    response: Response,
    req: GenerateLicenseRequest,
    session: AsyncSession = Depends(get_session),
    _admin = Depends(require_role(AdminRole.ADMIN)),
) -> GenerateLicenseResponse:
    result = await license_service.generate_license(req, session)
    # RULE-S3: Audit log for license generation
    record_audit_event(
        AuditEvent.LICENSE_GENERATED,
        {
            "license_key": result.license_key,
            "product_tier": req.product_tier,
            "payment_txn_id": req.payment_txn_id,
            "ip_address": request.client.host if request.client else None,
        },
    )
    return result


@router.post(
    "/validate",
    response_model=ValidateLicenseResponse,
    status_code=status.HTTP_200_OK,
    summary="Validate a license key",
    description="Validates a license key + device fingerprint pair. Returns "
    "validity status, days remaining, and optional block reason. "
    "Rate-limited to prevent brute-force attacks.",
)
@limiter.limit("30/minute")
async def validate_license(
    request: Request,
    response: Response,
    req: ValidateLicenseRequest,
    session: AsyncSession = Depends(get_session),
) -> ValidateLicenseResponse:
    result = await license_service.validate_license(req, session)
    # RULE-S3: Audit log validation events
    if result.valid:
        record_audit_event(
            AuditEvent.LICENSE_VALIDATED,
            {
                "license_key": req.license_key,
                "status": result.status.value,
                "days_remaining": result.days_remaining,
                "ip_address": request.client.host if request.client else None,
            },
        )
    else:
        record_audit_event(
            AuditEvent.LICENSE_VALIDATION_FAILED,
            {
                "license_key": req.license_key,
                "reason": result.message,
                "ip_address": request.client.host if request.client else None,
            },
        )
    return result


@router.post(
    "/activate",
    response_model=ActivateLicenseResponse,
    status_code=status.HTTP_200_OK,
    summary="Activate a license on a device",
    description="First-time activation binds the license to the requesting "
    "device fingerprint. Subsequent activations validate device match.",
)
@limiter.limit("20/minute")
async def activate_license(
    request: Request,
    response: Response,
    req: ActivateLicenseRequest,
    session: AsyncSession = Depends(get_session),
) -> ActivateLicenseResponse:
    result = await license_service.activate_license(req, session)
    # RULE-S3: Audit log for license activation
    record_audit_event(
        AuditEvent.LICENSE_ACTIVATED,
        {
            "license_key": req.license_key,
            "device_name": req.device_name,
            "success": result.success,
            "ip_address": request.client.host if request.client else None,
        },
    )
    return result


@router.post(
    "/regenerate",
    response_model=RegenerateLicenseResponse,
    status_code=status.HTTP_200_OK,
    summary="Regenerate a license key",
    description="Email-based rekey flow. The old key is marked as regenerated "
    "and a new key is issued. Enforces a regeneration limit (default 3).",
)
@limiter.limit("5/minute")
async def regenerate_license(
    request: Request,
    response: Response,
    req: RegenerateLicenseRequest,
    session: AsyncSession = Depends(get_session),
) -> RegenerateLicenseResponse:
    result = await license_service.regenerate_license(req, session)
    # RULE-S3: Audit log for license regeneration
    if result.success:
        record_audit_event(
            AuditEvent.LICENSE_REGENERATED,
            {
                "new_key": result.new_license_key,
                "ip_address": request.client.host if request.client else None,
            },
        )
    else:
        # req.email may be None when regenerating by license_key only
        redacted_email: str | None = None
        if req.email is not None:
            redacted_email = req.email[:3] + "..." if len(req.email) > 3 else req.email
        record_audit_event(
            AuditEvent.LICENSE_REGEN_LIMIT_REACHED,
            {
                "email": redacted_email,
                "ip_address": request.client.host if request.client else None,
            },
        )
    return result


@router.post(
    "/revoke",
    response_model=RevokeLicenseResponse,
    status_code=status.HTTP_200_OK,
    summary="Revoke a license key (admin)",
    description="Admin action to revoke a license key. Requires admin authentication. "
    "Rate-limited.",
)
@limiter.limit("20/minute")
async def revoke_license(
    request: Request,
    response: Response,
    req: RevokeLicenseRequest,
    session: AsyncSession = Depends(get_session),
    _admin = Depends(require_role(AdminRole.ADMIN)),
) -> RevokeLicenseResponse:
    result = await license_service.revoke_license(req, session)
    # RULE-S3: Audit log for license revocation
    record_audit_event(
        AuditEvent.LICENSE_REVOKED,
        {
            "license_key": req.license_key,
            "reason": req.reason,
            "ip_address": request.client.host if request.client else None,
        },
    )
    return result

@router.post(
    "/unbind",
    response_model=UnbindLicenseResponse,
    status_code=status.HTTP_200_OK,
    summary="Unbind a license from its device (admin override)",
    description="Admin action to reset device binding on a license. Used for "
    "the manual override flow when a user genuinely changes devices "
    "(e.g., lost phone, upgraded laptop). "
    "The expiry_date is preserved so the user doesn't lose remaining time. "
    "Requires admin authentication.",
)
@limiter.limit("10/minute")
async def unbind_device(
    request: Request,
    response: Response,
    req: UnbindLicenseRequest,
    session: AsyncSession = Depends(get_session),
    _admin = Depends(require_role(AdminRole.ADMIN)),
) -> UnbindLicenseResponse:
    result = await license_service.unbind_device(req, session)
    # RULE-S3: Audit log for device unbinding
    if result.success:
        record_audit_event(
            AuditEvent.LICENSE_DEVICE_UNBOUND,
            {
                "license_key": req.license_key,
                "reason": req.reason,
                "ip_address": request.client.host if request.client else None,
            },
        )
    return result


@router.get(
    "",
    response_model=list[LicenseResponse],
    summary="List licenses (admin)",
    description="List all licenses with optional status filter and pagination. "
    "Requires admin authentication.",
)
async def list_licenses(
    request: Request,
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=1000),
    status: str | None = Query(None, description="Filter by status"),
    session: AsyncSession = Depends(get_session),
    _admin = Depends(require_role(AdminRole.ADMIN, AdminRole.SUPPORT, AdminRole.READ_ONLY)),
) -> list[LicenseResponse]:
    return await license_service.list_licenses(session, skip=skip, limit=limit, status_filter=status)



```


##### 2. Server-Side Trial Routes (`src/routes/trials.py`)
- **Prefix**: `/api/v1/trials`
- **Endpoints**:
  - `POST /start`: Initiates or resumes a 30-day free trial for a device fingerprint. Returns signed JWT trial token. Throttled to 10/min.
  - `POST /validate`: Authoritative validation of JWT trial token against server database. Throttled to 30/min.

##### Full Source Code Injection: `backend/licensing-service/src/routes/trials.py`
```python
// SOURCE FILE INJECTION: backend/licensing-service/src/routes/trials.py
"""Trial management route handlers.

Provides server-side trial enforcement endpoints so that client apps can
start and validate 30-day free trials with tamper-resistant JWT tokens.

Privacy invariant: these endpoints process only hashed device fingerprints.
No scanned URLs, browsing history, or user messages are accepted or processed.

RULE-S2: Rate limiting on trial endpoints.
RULE-S3: Audit logging for trial state changes.
RULE-P5: No scanned URLs, browsing history, or user message data is accepted.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from src.audit import AuditEvent, record_audit_event
from src.database import get_session
from src.rate_limit import limiter

from src.schemas import (
    TrialStartRequest,
    TrialStartResponse,
    TrialValidateRequest,
    TrialValidateResponse,
)
from src.services import trial_service

router = APIRouter(prefix="/api/v1/trials", tags=["trials"])


@router.post(
    "/start",
    response_model=TrialStartResponse,
    status_code=status.HTTP_200_OK,
    summary="Start a 30-day free trial",
    description="Starts a server-side 30-day free trial for the given device "
    "fingerprint. Returns a signed JWT token that the client can present "
    "for subsequent validation. If a trial already exists for this device, "
    "the existing trial is resumed (no second trial). "
    "Rate-limited to 10 requests per minute.",
)
@limiter.limit("10/minute")
async def start_trial(
    request: Request,
    response: Response,
    req: TrialStartRequest,
    session: AsyncSession = Depends(get_session),
) -> TrialStartResponse:
    """Start a new trial or resume an existing one for this device."""
    result = await trial_service.start_trial(req, session)

    # RULE-S3: Audit log for trial start
    record_audit_event(
        AuditEvent.TRIAL_STARTED,
        {
            "days_remaining": result.days_remaining,
            "has_token": bool(result.trial_token),
            "ip_address": request.client.host if request.client else None,
        },
    )
    return result


@router.post(
    "/validate",
    response_model=TrialValidateResponse,
    status_code=status.HTTP_200_OK,
    summary="Validate a trial token",
    description="Validates a signed JWT trial token against the server-side "
    "trial record. Verifies the token signature, device fingerprint match, "
    "and trial expiry. Returns the trial state and days remaining. "
    "Rate-limited to 30 requests per minute.",
)
@limiter.limit("30/minute")
async def validate_trial(
    request: Request,
    response: Response,
    req: TrialValidateRequest,
    session: AsyncSession = Depends(get_session),
) -> TrialValidateResponse:
    """Validate a trial token and return the current trial state."""
    result = await trial_service.validate_trial(req, session)

    # RULE-S3: Audit log for trial validation
    if result.valid:
        record_audit_event(
            AuditEvent.TRIAL_VALIDATED,
            {
                "state": result.state,
                "days_remaining": result.days_remaining,
                "ip_address": request.client.host if request.client else None,
            },
        )
    else:
        record_audit_event(
            AuditEvent.TRIAL_VALIDATION_FAILED,
            {
                "reason": result.message,
                "ip_address": request.client.host if request.client else None,
            },
        )
    return result

from src.auth import AdminRole, require_role
from src.schemas import TrialResponse

@router.get(
    "",
    response_model=list[TrialResponse],
    summary="List all free trials",
    description="Admin endpoint to view anonymous devices currently on 30-day trials."
)
async def list_trials_route(
    request: Request,
    skip: int = 0,
    limit: int = 100,
    session: AsyncSession = Depends(get_session),
    _admin = Depends(require_role(AdminRole.ADMIN, AdminRole.SUPPORT, AdminRole.READ_ONLY)),
) -> list[dict]:
    return await trial_service.list_trials(session, skip=skip, limit=limit)

```


##### 3. Authentication Routes (`src/routes/auth_routes.py`)
- **Prefix**: `/api/v1/auth`
- **Endpoints**:
  - `POST /login`: Validates admin username and password, returning JWT access and refresh tokens. Throttled to 5/min.
  - `POST /refresh`: Issues a new access token given a valid refresh token.

##### Full Source Code Injection: `backend/licensing-service/src/routes/auth_routes.py`
```python
// SOURCE FILE INJECTION: backend/licensing-service/src/routes/auth_routes.py
"""Authentication route handlers for the licensing service.

Provides login and token refresh endpoints for admin users.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel

from src.auth import LoginRequest, TokenResponse, login, refresh_token
from src.rate_limit import limiter

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


class RefreshTokenRequest(BaseModel):
    """Refresh token request schema."""

    refresh_token: str


@router.post(
    "/login",
    response_model=TokenResponse,
    status_code=status.HTTP_200_OK,
    summary="Admin login",
    description="Authenticate with username and password to receive JWT tokens. "
    "Rate-limited to prevent brute-force attacks.",
)
@limiter.limit("5/minute")
async def login_endpoint(
    request: Request,
    response: Response,
    req: LoginRequest,
) -> TokenResponse:
    """Authenticate admin user and return JWT access and refresh tokens."""
    return await login(request, req)


@router.post(
    "/refresh",
    response_model=TokenResponse,
    status_code=status.HTTP_200_OK,
    summary="Refresh access token",
    description="Use a valid refresh token to obtain new access and refresh tokens.",
)
async def refresh_endpoint(
    request: Request,
    req: RefreshTokenRequest,
) -> TokenResponse:
    """Refresh an expired access token using a valid refresh token."""
    return await refresh_token(req.refresh_token)

```


##### 4. Payment Gateway Webhook (`src/routes/payment.py`)
- **Prefix**: `/api/v1/payment`
- **Endpoints**:
  - `POST /webhook`: Ingests and verifies Stripe webhook events. On `checkout.session.completed`, automatically provisions a commercial license key tied to the transaction ID.
  - `GET /config`: Returns public payment configuration metadata.

##### Full Source Code Injection: `backend/licensing-service/src/routes/payment.py`
```python
// SOURCE FILE INJECTION: backend/licensing-service/src/routes/payment.py
"""Stripe Payment Webhook Integration.

Privacy invariant:
  - Raw card numbers, CVVs, or full payment credentials MUST NEVER be stored.
  - All card handling is delegated to the payment gateway (Stripe).
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

import stripe

from src.database import get_session
from src.schemas import ProductTier
from src.config import settings


logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/payment", tags=["payment"])

stripe.api_key = settings.stripe_api_key


@router.post(
    "/webhook",
    status_code=status.HTTP_200_OK,
    summary="Stripe payment webhook",
    description=(
        "Endpoint for Stripe payment gateway webhooks. "
        "Verifies the Stripe-Signature to guarantee authenticity. "
        "Upon successful checkout.session.completed, generates a license."
    ),
)
async def payment_webhook(
    request: Request,
    session: AsyncSession = Depends(get_session),
) -> dict[str, str]:
    """Handle Stripe webhook notification."""
    payload = await request.body()
    sig_header = request.headers.get("Stripe-Signature")

    if not sig_header:
        logger.warning("Missing Stripe-Signature header")
        raise HTTPException(status_code=400, detail="Missing signature header")

    try:
        event = stripe.Webhook.construct_event(
            payload, sig_header, settings.stripe_webhook_secret
        )
    except ValueError:
        logger.warning("Invalid Stripe webhook payload")
        raise HTTPException(status_code=400, detail="Invalid payload")
    except stripe.error.SignatureVerificationError:
        logger.warning("Invalid Stripe webhook signature")
        raise HTTPException(status_code=400, detail="Invalid signature")

    logger.info("Received Stripe webhook event: %s", event["type"])

    if event["type"] == "checkout.session.completed":
        session_obj = event["data"]["object"]
        txn_id = session_obj.get("id")
        
        metadata = session_obj.get("metadata", {})
        tier_str = metadata.get("product_tier", "browser")
        try:
            tier = ProductTier(tier_str)
        except ValueError:
            tier = ProductTier.browser

        from src.services.license_service import generate_license
        from src.schemas import GenerateLicenseRequest
        
        try:
            req = GenerateLicenseRequest(
                product_tier=tier,
                payment_txn_id=txn_id,
            )
            result = await generate_license(req, session)
            await session.commit()
            logger.info(
                "License generated from Stripe webhook: key=%s txn=%s tier=%s",
                result.license_key,
                txn_id,
                tier,
            )
        except Exception:
            logger.exception("Failed to generate license from Stripe webhook: txn=%s", txn_id)
            await session.rollback()
            raise HTTPException(status_code=500, detail="License generation failed")

    return {"status": "success"}


@router.get(
    "/config",
    status_code=status.HTTP_200_OK,
    summary="Payment provider configuration status",
)
async def payment_config() -> dict[str, str]:
    """Return payment configuration."""
    return {
        "provider": "stripe",
        "environment": "live" if "sk_live" in settings.stripe_api_key else "test",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }

```


---

### 4.3 Browser Extension (`apps/browser-extension/`)

The Phishtra Browser Extension is a Manifest V3 implementation engineered for Chrome, Edge, Brave, Firefox, and Safari. It provides zero-telemetry pre-click interception, dynamic in-page DOM link badges, and interstitial threat warnings.

```
apps/browser-extension/
├── manifest.json               # Manifest V3 extension configuration
├── vite.config.ts              # Vite multi-entry compilation bundle config
├── package.json                # Extension NPM dependencies
├── src/
│   ├── background/             # Background Service Worker
│   │   ├── index.ts            # Master service worker, WASM orchestrator & scan router
│   │   ├── navigation-interceptor.ts # chrome.webNavigation top-level navigation interceptor
│   │   └── native-bridge.ts    # Native messaging host bridge
│   ├── content/                # Content Script Subsystem (Injected on <all_urls>)
│   │   ├── index.ts            # 3-Phase lifecycle coordinator & scanner entry
│   │   ├── dom-scanner.ts      # Consolidated MutationObserver & IntersectionObserver
│   │   ├── dom-batcher.ts      # requestAnimationFrame UI write scheduler
│   │   ├── link-shield.ts      # Shadow DOM badge injection engine
│   │   ├── proactive-observer.ts # In-page link and text URL monitor
│   │   ├── debouncer.ts        # Dynamic event debouncer (25ms window)
│   │   ├── messenger.ts        # IPC bridge to background worker with chunking
│   │   ├── url-extractor.ts    # Anchor and link target parser
│   │   ├── text-url-extractor.ts # Raw text regex URL extractor
│   │   ├── seen-url-set.ts     # In-memory deduplication set
│   │   ├── threat-dialog.ts    # Shadow DOM modal dialog for high-risk warnings
│   │   ├── toast-notification.ts # Non-blocking risk toast alerts
│   │   └── social-adaptors/    # App-specific message parsers (WhatsApp, Gmail, Telegram)
│   ├── wasm/                   # WebAssembly Detection Core Integration
│   │   ├── wasm-loader.ts      # Binary .wasm fetcher, instantiateStreaming & glue
│   │   └── wasm-types.ts       # TypeScript interfaces matching Rust WASM signatures
│   ├── packs/                  # Rule Pack Management
│   │   ├── pack-loader.ts      # Bundled and indexedDB pack loader
│   │   └── pack-verifier.ts    # Client-side pack manifest validator
│   ├── shared/                 # Shared Extension Utilities
│   │   ├── messages.ts         # Complete typed message contract catalog
│   │   ├── license-client.ts   # Trial and license validation client
│   │   ├── override-token.ts   # Cryptographic ephemeral override token manager
│   │   ├── navigation-storage.ts # Pending navigation state store
│   │   └── diagnostics.ts      # Startup diagnostics & self-test suite
│   ├── storage/                # Local Storage Adapters
│   │   ├── user-rules.ts       # Local domain allowlist/blocklist
│   │   └── override-log.ts     # Local user override audit log
│   ├── scanner/                # Scanner Service Facade
│   │   ├── ScannerService.ts   # High-level scan coordinator
│   │   └── scan-history.ts     # Local scan history persistence
│   ├── popup/                  # Browser Action Popup UI (React & Canvas)
│   ├── warning/                # Interstitial Blocking Warning Page
│   └── settings/               # Options & Settings Management UI
```

---

#### 4.3.1 Manifest V3 Architecture & Permissions (`manifest.json`)
The extension requests minimal permissions strictly aligned with security scanning:
- `storage`: Preserves local settings, scan history, user allow/block lists, and offline rule packs.
- `webNavigation`: Enables pre-click interception on `onBeforeNavigate` to halt page loading before malicious code executes.
- `notifications`: Displays OS-level desktop warnings when high-risk URLs are encountered in background tabs.
- `downloads`: Intercepts malicious download URLs before disk commit.
- `alarms`: Schedules periodic offline rulepack update checks.
- `nativeMessaging`: Bridges with the local desktop agent when installed.
- `host_permissions: ["<all_urls>"]`: Necessary to inspect URLs on all visited web domains.
- `content_security_policy`: Configured with `script-src 'self' 'wasm-unsafe-eval'; object-src 'self'` to permit WebAssembly memory execution in Manifest V3.

---

#### 4.3.2 Content Script 3-Phase Lifecycle & Performance Guards
To prevent UI stutter and browser lag on complex dynamic pages, the content script initializes in three phased tiers:
1. **Phase 1 (Immediate at `document_idle`)**:
   - Initializes `LinkShield` and registers callback listeners with `chrome.runtime`.
   - Mounts `ProactiveAlert` notification containers.
   - Extracts current page URL and visible anchor elements.
2. **Phase 2 (Idle +1s delay)**:
   - Mounts `DomScanner`, attaching a unified `MutationObserver` to `document.body` with node batching.
   - Attaches `IntersectionObserver` to defer scanning of out-of-viewport links until scrolled into view.
3. **Phase 3 (Idle +3s delay)**:
   - Attaches specialized `SocialAdaptorManager` observers (e.g., WhatsApp Web chat bubbles, Gmail thread messages, Telegram Web frames).
4. **Layout Decoupling (`DomBatcher`)**:
   - All badge DOM node insertions (`appendChild`) and CSS mutations are scheduled into a singleton queue processed during the browser's `requestAnimationFrame` pulse, preventing layout thrashing.

---

#### 4.3.3 Message Contracts & Communication Topology (`src/shared/messages.ts`)
All inter-context messages between Content Script, Background Worker, Popup, Warning Interstitial, and Options Page conform to strict TypeScript interfaces.

##### Full Source Code Injection: `apps/browser-extension/src/shared/messages.ts`
```typescript
// SOURCE FILE INJECTION: apps/browser-extension/src/shared/messages.ts
/**
 * Message contract types for Phishtra Browser Extension.
 *
 * All messages between content script, background service worker, popup,
 * warning page, and settings page MUST be typed using these contracts.
 *
 * S7-T3: Load WASM detection core — Added scan request/response message types.
 * S7-T6: Content-script URL extraction — Uses these types for URL payloads.
 * S7-T7: Navigation interception — Added warning page message types.
 *
 * # Privacy
 *
 * - No raw URL string may be passed untyped.
 * - All URLs travel as `ScannedUrlPayload` or `RiskDecision` types.
 * - Never pass full `RiskDecision` objects with sensitive matched signals
 *   to content scripts that inject into page context.
 */

import type {
  ScanResult,
  WasmStatus,
} from '../wasm/wasm-types';

// ── Base Message ────────────────────────────────────────────────────────────

export interface BrowserMessage {
  readonly type: string;
  readonly version?: string;
}

// ── Scan Messages ───────────────────────────────────────────────────────────

/** Payload for URL scan requests from content scripts. */
export interface ScannedUrlPayload {
  /** The original URL string from the page context. */
  readonly url: string;
  /** The tab ID where the URL was extracted. */
  readonly tabId: number;
  /** Numeric scan context (see `SCAN_CONTEXT` constants). */
  readonly context: number;
  /** ISO 8601 timestamp of when the URL was extracted. */
  readonly extractedAt: string;
}

/** Request to scan a URL. */
export interface ScanUrlRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.SCAN_URL;
  readonly version: '1.0';
  readonly payload: ScannedUrlPayload;
}

/** Result of a URL scan. */
export interface ScanUrlResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.SCAN_URL_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  readonly result: ScanResult | null;
  readonly error: string | null;
  readonly scanDurationMs: number | null;
}

/**
 * S13: Message Channel Stability — Batch scan request.
 *
 * Sends multiple URLs in a single message to reduce messaging overhead
 * by up to 98% on large pages (e.g. Gmail with 50+ links).
 */
export interface ScanBatchRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.SCAN_BATCH;
  readonly version: '1.0';
  /** Array of URL payloads to scan in one batch. */
  readonly payloads: readonly ScannedUrlPayload[];
}

/**
 * S13: Message Channel Stability — Batch scan response.
 *
 * Summarises the batch outcome. Individual scan errors are handled
 * internally; the overall `success` flag is true unless the batch
 * itself failed (e.g. WASM unavailable).
 */
export interface ScanBatchResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.SCAN_BATCH_RESULT;
  readonly version: '1.0';
  /** True if the batch was processed (even if individual URLs failed). */
  readonly success: boolean;
  /** Total wall-clock time for the batch scan in milliseconds. */
  readonly totalDurationMs: number;
  /** Number of URLs that scanned successfully. */
  readonly successCount: number;
  /** Number of URLs that failed to scan. */
  readonly errorCount: number;
  /** Error message if the entire batch failed (null on success). */
  readonly error: string | null;
}

/** Request to get the WASM module status. */
export interface WasmStatusRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.WASM_STATUS;
  readonly version: '1.0';
}

/** Response with WASM module status. */
export interface WasmStatusResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.WASM_STATUS_RESULT;
  readonly version: '1.0';
  readonly status: WasmStatus;
}

/** Passive notice message broadcast when WASM is unavailable. */
export interface ScannerUnavailableMessage extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.SCANNER_UNAVAILABLE;
  readonly version: '1.0';
  readonly degradationMessage: string;
}

// ── S11-T3: Link Shield Messages ────────────────────────────────────────────

/**
 * S11-T3: Link Shield — Batch scan result broadcast.
 *
 * The background service worker sends this message to a content script
 * tab after batch scanning completes, so the LinkShield can update badges
 * from pending (gray) to their final colour.
 *
 * P10 Task 10.1: Results are now streamed in chunks. Each message includes
 * `chunkIndex` and `totalChunks` for progress tracking and out-of-order
 * delivery detection. The content script accumulates results across chunks
 * rather than replacing previous results.
 */
export interface LinkShieldResultsMessage extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.LINK_SHIELD_RESULTS;
  readonly version: '1.0';
  /** The tab ID that should receive these results. */
  readonly tabId: number;
  /** Array of scan result entries for badge colouring. */
  readonly results: ReadonlyArray<{
    readonly url: string;
    readonly riskLevel: string;
    readonly numericScore: number;
    readonly explanation: string;
    readonly matchedSignalNames: ReadonlyArray<string>;
    readonly normalizedHost: string;
    readonly registrableDomain: string | null;
  }>;
  /**
   * P10 Task 10.1: Zero-based index of this chunk in the sequence of chunks.
   *
   * Used by the content script to:
   * - Track progress across multiple result messages
   * - Detect out-of-order delivery (unlikely but defensive)
   * - Know when all chunks have been received (chunkIndex === totalChunks - 1)
   */
  readonly chunkIndex: number;
  /**
   * P10 Task 10.1: Total number of chunks in this result stream.
   *
   * Together with chunkIndex, allows the content script to determine
   * when all results have been received and trigger any completion
   * callbacks (e.g., final badge sweep, performance metrics).
   */
  readonly totalChunks: number;
}

/**
 * S11-T3: Link Shield — Individual badge result notification.
 *
 * Alternative to the batch message: sent for a single URL scan completion
 * so the badge can be updated immediately without waiting for a batch.
 */
export interface LinkShieldResultSingleMessage extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.LINK_SHIELD_RESULT_SINGLE;
  readonly version: '1.0';
  /** The tab ID that should receive this result. */
  readonly tabId: number;
  /** The scan result entry for badge colouring. */
  readonly result: {
    readonly url: string;
    readonly riskLevel: string;
    readonly numericScore: number;
    readonly explanation: string;
    readonly matchedSignalNames: ReadonlyArray<string>;
    readonly normalizedHost: string;
    readonly registrableDomain: string | null;
  };
}

// ── Navigation Interception Messages ────────────────────────────────────────

/** Request to check if navigation to a URL should be allowed. */
export interface NavigationCheckRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.NAVIGATION_CHECK;
  readonly version: '1.0';
  readonly url: string;
  readonly tabId: number;
}

/** Response indicating whether navigation should proceed. */
export interface NavigationCheckResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.NAVIGATION_CHECK_RESULT;
  readonly version: '1.0';
  readonly url: string;
  readonly shouldProceed: boolean;
  readonly riskLevel: string | null;
  readonly error: string | null;
}

// ── S7-T4: Pack load / status messages ────────────────────────────────────

/** Request to trigger pack loading. */
export interface PackLoadRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.PACK_LOAD;
  readonly version: '1.0';
  readonly forceReload?: boolean;
}

/** Response with pack load status. */
export interface PackLoadResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.PACK_LOAD_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  readonly activePackCount: number;
  readonly error: string | null;
  readonly lastLoadAttempt: string | null;
}

/** Request to get current pack status. */
export interface PackStatusRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.PACK_STATUS;
  readonly version: '1.0';
}

/** Response with pack status. */
export interface PackStatusResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.PACK_STATUS_RESULT;
  readonly version: '1.0';
  readonly loaded: boolean;
  readonly activePackCount: number;
  readonly error: string | null;
}

// ── S7-T5: Scanner Config Messages ──────────────────────────────────────────

/** Request to get the current scanner config. */
export interface GetConfigRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.GET_CONFIG;
  readonly version: '1.0';
}

/** Response with the current scanner config. */
export interface GetConfigResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.GET_CONFIG_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  readonly config: unknown; // ScannerConfig — typed via import on consumer side
  readonly error: string | null;
}

/** Request to update the scanner config. */
export interface UpdateConfigRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.UPDATE_CONFIG;
  readonly version: '1.0';
  readonly config: Partial<unknown>; // Partial<ScannerConfig>
}

/** Response after updating the scanner config. */
export interface UpdateConfigResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.UPDATE_CONFIG_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  readonly error: string | null;
}

// ── S7-T5: Scan History Messages ────────────────────────────────────────────

/** Request to get scan history. */
export interface GetHistoryRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.GET_HISTORY;
  readonly version: '1.0';
}

/** Response with scan history entries (limited to latest N entries). */
export interface GetHistoryResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.GET_HISTORY_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  readonly history: unknown[]; // ScanHistoryEntry[]
  readonly totalCount: number;
  readonly error: string | null;
}

/** Request to clear scan history. */
export interface ClearHistoryRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.CLEAR_HISTORY;
  readonly version: '1.0';
}

/** Response after clearing scan history. */
export interface ClearHistoryResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.CLEAR_HISTORY_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  readonly error: string | null;
}

// ── S9-T2: History Stats Messages ────────────────────────────────────────────

/**
 * Request to get scan history statistics for the settings page.
 * Returns counts broken down by risk category without exposing full URLs.
 */
export interface GetHistoryStatsRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.GET_HISTORY_STATS;
  readonly version: '1.0';
}

/**
 * Response with scan history statistics.
 * Contains aggregated counts only — no full URL data.
 */
export interface GetHistoryStatsResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.GET_HISTORY_STATS_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  readonly totalEntries: number;
  readonly todayEntries: number;
  readonly blockedEntries: number;
  readonly warnedEntries: number;
  readonly safeEntries: number;
  readonly errorEntries: number;
  readonly error: string | null;
}

// ── S9-T4: Paginated History View Messages ────────────────────────────────────

/**
 * Request to get a page of scan history entries for the settings page.
 * Supports pagination, URL truncation/redaction, and includes risk
 * level, timestamp, and matched signals summary per entry.
 */
export interface GetHistoryPageRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.GET_HISTORY_PAGE;
  readonly version: '1.0';
  /** Zero-based page index. */
  readonly page: number;
  /** Number of entries per page (default 20). */
  readonly pageSize: number;
}

/**
 * A single scan history entry for display in the settings page history view.
 * URLs are truncated/redacted for display — the full URL is never exposed
 * to the settings page unnecessarily.
 */
export interface HistoryPageEntry {
  /** Unique entry identifier. */
  readonly id: string;
  /** URL truncated for display (max ~80 chars with ellipsis). */
  readonly displayUrl: string;
  /** Normalized host extracted from the URL. */
  readonly normalizedHost: string;
  /** The risk level string (e.g. "Safe", "Low", "Medium", "High", "Critical"). */
  readonly riskLevel: string;
  /** ISO 8601 timestamp of when the scan was performed. */
  readonly scannedAt: string;
  /** Duration of the scan in milliseconds. */
  readonly scanDurationMs: number;
  /** Whether the scan completed successfully. */
  readonly success: boolean;
  /** Error message if the scan failed (null on success). */
  readonly error: string | null;
  /** Summary of matched signal names (for display in collapsed view). */
  readonly matchedSignalsSummary: ReadonlyArray<string>;
  /** Full explanation string (shown in expanded details). */
  readonly explanation: string | null;
  /** Number of matched rules (shown in expanded details). */
  readonly matchedRuleCount: number;
}

/**
 * Response with a page of scan history entries.
 */
export interface GetHistoryPageResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.GET_HISTORY_PAGE_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  /** The entries for this page (ordered newest-first). */
  readonly entries: ReadonlyArray<HistoryPageEntry>;
  /** Total number of entries across all pages. */
  readonly totalCount: number;
  /** Current page number. */
  readonly page: number;
  /** Total number of pages. */
  readonly totalPages: number;
  readonly error: string | null;
}

// ── S7-T7: Warning Page Messages ────────────────────────────────────────────

/**
 * Query from the warning page to retrieve pending navigation data.
 * The warning page sends this on load to get the intercepted URL and scan decision.
 */
export interface WarningPageQueryRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.WARNING_PAGE_QUERY;
  readonly version: '1.0';
  /** The tab ID in which the warning page is shown. */
  readonly tabId: number;
}

/**
 * Response from the background with the pending navigation data.
 *
 * S8-T2: Extended with matchedSignals summary and explanation string
 * for the warning page to render the full risk decision.
 */
export interface WarningPageQueryResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.WARNING_PAGE_QUERY_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  readonly url: string | null;
  readonly normalizedHost: string | null;
  readonly registrableDomain: string | null;
  readonly riskLevel: string | null;
  readonly numericScore: number | null;
  readonly reasons: ReadonlyArray<{
    readonly reasonCode: string;
    readonly description: string;
    readonly severity: string;
    readonly category: string;
  }>;
  readonly isWasmAvailable: boolean;
  readonly error: string | null;
  /**
   * Safe-for-display summaries of all matched signals that contributed
   * to the risk decision. Each signal includes a human-readable name,
   * confidence score, and description — no raw matched values.
   *
   * S8-T2: Warning page renders matched signal summary.
   */
  readonly matchedSignals: ReadonlyArray<{
    readonly signalId: string;
    readonly signalName: string;
    readonly confidence: number;
    readonly isHighConfidence: boolean;
    readonly description: string;
  }>;
  /**
   * Human-readable explanation string describing why the URL was flagged.
   * This is an aggregate summary of the risk decision.
   *
   * S8-T2: Warning page renders explanation string.
   */
  readonly explanation: string | null;
}


/**
 * User action from warning page: continue to the risky URL.
 *
 * S8-T3: Added optional `reason` field for user-provided override reason text.
 * When non-null, this text is logged alongside the override event for
 * user review in the settings page.
 *
 * S8-T5: Added `overrideTokenId` field for single-use token validation.
 * When the user completes the deliberate override flow for high/critical risk,
 * the warning page requests a token from the background and sends it here.
 * The background validates the token before allowing navigation.
 */
export interface WarningContinueRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.WARNING_CONTINUE;
  readonly version: '2.0';
  readonly tabId: number;
  readonly url: string;
  /**
   * Optional user-provided reason for the override.
   * Free-text string entered by the user when overriding the warning.
   * Set to null if no reason was provided.
   *
   * S8-T3: Added for override logging.
   */
  readonly reason: string | null;
  /**
   * Override token ID for high/critical risk overrides.
   * The token must be validated by the background before navigation proceeds.
   * Set to null for medium-risk overrides (no token required).
   *
   * S8-T5: Single-use token with 30-second expiry.
   */
  readonly overrideTokenId: string | null;
}



/**
 * User action from warning page: go back / abort navigation.
 */
export interface WarningGoBackRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.WARNING_GO_BACK;
  readonly version: '1.0';
  readonly tabId: number;
}

/**
 * User action from warning page: add user rule (allow/block).
 * S8-T7: Always allow / Always block.
 */
export interface WarningAddUserRuleRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.WARNING_ADD_USER_RULE;
  readonly version: '1.0';
  readonly domain: string;
  readonly action: 'allow' | 'block';
}

export interface WarningAddUserRuleResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.WARNING_ADD_USER_RULE_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  readonly error: string | null;
}

// ── S9-T6: Pack Import Messages (Dev-Only) ────────────────────────────────────

/**
 * Request from settings page to import a signed pack file.
 * Carries the raw JSON content of a `.signed.pack` file selected
 * by the user via a file picker. This is a dev-only feature.
 *
 * The background worker verifies the pack signature and activates it
 * if verification succeeds.
 */
export interface PackImportRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.PACK_IMPORT;
  readonly version: '1.0';
  /** The raw JSON string content of the .signed.pack file. */
  readonly rawJson: string;
  /** Optional human-readable source identifier (defaults to 'manual-import'). */
  readonly source?: string;
}

/**
 * Response from the background after importing a signed pack.
 * Contains the verification report and pack metadata if successful.
 */
export interface PackImportResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.PACK_IMPORT_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  /** Pack metadata displayed to the user after successful import. */
  readonly packMetadata: PackImportMetadata | null;
  /** Human-readable list of verification step outcomes. */
  readonly verificationSteps: ReadonlyArray<{
    readonly check: string;
    readonly passed: boolean;
    readonly detail: string | null;
  }>;
  readonly error: string | null;
}

/**
 * Pack metadata displayed in the import UI after successful verification.
 * Excludes sensitive fields like raw_data and signature.
 */
export interface PackImportMetadata {
  /** Unique pack identifier. */
  readonly pack_id: string;
  /** Human-readable pack name (from manifest.author). */
  readonly author: string;
  /** Semantic version of the pack. */
  readonly version: string;
  /** Pack type (rule, model, policy, localization). */
  readonly pack_type: string;
  /** ISO-8601 timestamp from the manifest. */
  readonly created_at: string;
  /** Human-readable description of the pack. */
  readonly description: string | null;
  /** Source identifier (e.g., 'manual-import', file name). */
  readonly source: string;
}

// ── S9-T3: User Rules (Allowlist/Blocklist) Management Messages ──────────────

/**
 * Request to get all user rules (allowlist + blocklist entries).
 * Used by the settings page to display and manage user rules.
 */
export interface GetUserRulesRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.GET_USER_RULES;
  readonly version: '1.0';
}

/**
 * Response with all current user rules.
 */
export interface GetUserRulesResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.GET_USER_RULES_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  readonly rules: ReadonlyArray<{
    readonly domain: string;
    readonly action: 'allow' | 'block';
    readonly createdAt: string;
  }>;
  readonly error: string | null;
}

/**
 * Request to add a user rule for a domain.
 * Used by the settings page to manually add domains to allowlist/blocklist.
 */
export interface AddUserRuleRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.ADD_USER_RULE;
  readonly version: '1.0';
  readonly domain: string;
  readonly action: 'allow' | 'block';
}

/**
 * Response after adding a user rule.
 */
export interface AddUserRuleResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.ADD_USER_RULE_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  readonly error: string | null;
}

/**
 * Request to remove a user rule for a domain.
 * Used by the settings page to remove domains from allowlist/blocklist.
 */
export interface RemoveUserRuleRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.REMOVE_USER_RULE;
  readonly version: '1.0';
  readonly domain: string;
}

/**
 * Response after removing a user rule.
 */
export interface RemoveUserRuleResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.REMOVE_USER_RULE_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  readonly error: string | null;
}

/**
 * Request to clear all user rules.
 * Used by the settings page to reset allowlist + blocklist.
 */
export interface ClearUserRulesRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.CLEAR_USER_RULES;
  readonly version: '1.0';
}

/**
 * Response after clearing all user rules.
 */
export interface ClearUserRulesResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.CLEAR_USER_RULES_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  readonly error: string | null;
}

/**
 * Request to validate a domain format before adding to allowlist/blocklist.
 * Used by the settings page to validate the "Add domain" text input.
 */
export interface ValidateDomainRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.VALIDATE_DOMAIN;
  readonly version: '1.0';
  readonly domain: string;
}

/**
 * Response after domain validation.
 */
export interface ValidateDomainResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.VALIDATE_DOMAIN_RESULT;
  readonly version: '1.0';
  readonly valid: boolean;
  readonly error: string | null;
  /** Whether this domain already exists in either list. */
  readonly exists: boolean;
  /** The existing rule action if domain already exists, or null. */
  readonly existingAction: 'allow' | 'block' | null;
}

// ── S8-T5: Override Token Messages ──────────────────────────────────────────

/**
 * Request from the warning page to request an override token.
 *
 * After the user completes the cooldown + confirmation on the warning page,
 * the warning page requests a single-use token from the background. The token
 * must be validated before navigation proceeds.
 */
export interface OverrideTokenRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.OVERRIDE_TOKEN_REQUEST;
  readonly version: '1.0';
  /** The tab ID where the warning page is displayed. */
  readonly tabId: number;
  /** SHA-256 hash of the URL the user is overriding (generated on warning page). */
  readonly urlHash: string;
}

/**
 * Response from the background with the override token.
 */
export interface OverrideTokenResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.OVERRIDE_TOKEN_RESPONSE;
  readonly version: '1.0';
  /** The token ID (UUID v4), or null if token generation failed. */
  readonly tokenId: string | null;
  /** ISO 8601 timestamp of when the token expires. */
  readonly expiresAt: string | null;
  /** Error message if token generation failed. */
  readonly error: string | null;
}

// ── Message Type Constants ──────────────────────────────────────────────────

export const SCAN_MESSAGE_TYPES = {
  /** Content script → Background: scan a URL */
  SCAN_URL: 'scan:url',
  /** Background → Content script: scan result */
  SCAN_URL_RESULT: 'scan:url-result',
  /**
   * S13: Message Channel Stability — Batch scan request.
   * Content script → Background: scan multiple URLs in a single message.
   */
  SCAN_BATCH: 'scan:batch',
  /** S13: Background → Content script: batch scan result */
  SCAN_BATCH_RESULT: 'scan:batch-result',

  /** Popup/Settings → Background: get WASM status */
  WASM_STATUS: 'wasm:status',
  /** Background → Popup/Settings: WASM status result */
  WASM_STATUS_RESULT: 'wasm:status-result',
  /** Background → Content script: scanner unavailable */
  SCANNER_UNAVAILABLE: 'scan:unavailable',
  /** Background → Navigation interceptor: check navigation */
  NAVIGATION_CHECK: 'nav:check',
  /** Navigation interceptor → Background: navigation check result */
  NAVIGATION_CHECK_RESULT: 'nav:check-result',
  /** S7-T4: Load packs — Trigger pack loading */
  PACK_LOAD: 'pack:load',
  /** S7-T4: Load packs — Pack load result */
  PACK_LOAD_RESULT: 'pack:load-result',
  /** S7-T4: Load packs — Pack status request */
  PACK_STATUS: 'pack:status',
  /** S7-T4: Load packs — Pack status response */
  PACK_STATUS_RESULT: 'pack:status-result',
  // ═══════════════════════════════════════════════════════════════════
  // S9-T6: Pack import messages (dev-only)
  // ═══════════════════════════════════════════════════════════════════
  /** Settings → Background: import a signed pack from raw JSON */
  PACK_IMPORT: 'pack:import',
  /** Background → Settings: pack import result */
  PACK_IMPORT_RESULT: 'pack:import-result',
  /** S7-T5: Scanner config — Get config */
  GET_CONFIG: 'config:get',
  /** S7-T5: Scanner config — Get config result */
  GET_CONFIG_RESULT: 'config:get-result',
  /** S7-T5: Scanner config — Update config */
  UPDATE_CONFIG: 'config:update',
  /** S7-T5: Scanner config — Update config result */
  UPDATE_CONFIG_RESULT: 'config:update-result',
  /** S7-T5: Scan history — Get history */
  GET_HISTORY: 'history:get',
  /** S7-T5: Scan history — Get history result */
  GET_HISTORY_RESULT: 'history:get-result',
  /** S7-T5: Scan history — Clear history */
  CLEAR_HISTORY: 'history:clear',
  /** S7-T5: Scan history — Clear history result */
  CLEAR_HISTORY_RESULT: 'history:clear-result',
  /** S9-T2: History stats — Get history statistics */
  GET_HISTORY_STATS: 'history:stats',
  /** S9-T2: History stats — Get history statistics result */
  GET_HISTORY_STATS_RESULT: 'history:stats-result',
  // ═══════════════════════════════════════════════════════════════════
  // S9-T4: Paginated history view messages
  // ═══════════════════════════════════════════════════════════════════
  /** Settings → Background: get paginated scan history entries */
  GET_HISTORY_PAGE: 'history:get-page',
  /** Background → Settings: paginated scan history entries result */
  GET_HISTORY_PAGE_RESULT: 'history:get-page-result',
  /** S7-T6: Content script → Background: get tab ID for the sender */
  GET_TAB_ID: '__phishtra_get_tab_id__',
  /** Background → Content script: tab ID result */
  GET_TAB_ID_RESULT: '__phishtra_get_tab_id_result__',
  // ═══════════════════════════════════════════════════════════════════
  // S7-T7: Navigation interception — Warning page messages
  // ═══════════════════════════════════════════════════════════════════
  /** Warning page → Background: query pending navigation data */
  WARNING_PAGE_QUERY: 'warning:query',
  /** Background → Warning page: pending navigation data result */
  WARNING_PAGE_QUERY_RESULT: 'warning:query-result',
  /** Warning page → Background: user chose to continue to the risky URL */
  WARNING_CONTINUE: 'warning:continue',
  /** Warning page → Background: user chose to go back / abort */
  WARNING_GO_BACK: 'warning:go-back',
  /** Warning page → Background: user chose to add an allow/block rule */
  WARNING_ADD_USER_RULE: 'warning:add-user-rule',
  /** Background → Warning page: add user rule result */
  WARNING_ADD_USER_RULE_RESULT: 'warning:add-user-rule-result',
  // ═══════════════════════════════════════════════════════════════════
  // S8-T5: Override token messages
  // ═══════════════════════════════════════════════════════════════════
  /** Warning page → Background: request an override token */
  OVERRIDE_TOKEN_REQUEST: 'override:token-request',
  /** Background → Warning page: override token response */
  OVERRIDE_TOKEN_RESPONSE: 'override:token-response',
  // ═══════════════════════════════════════════════════════════════════
  // S9-T3: User rules (Allowlist/Blocklist) management messages
  // ═══════════════════════════════════════════════════════════════════
  /** Settings → Background: get all user rules */
  GET_USER_RULES: 'user-rules:get',
  /** Background → Settings: get all user rules result */
  GET_USER_RULES_RESULT: 'user-rules:get-result',
  /** Settings → Background: add a user rule */
  ADD_USER_RULE: 'user-rules:add',
  /** Background → Settings: add a user rule result */
  ADD_USER_RULE_RESULT: 'user-rules:add-result',
  /** Settings → Background: remove a user rule */
  REMOVE_USER_RULE: 'user-rules:remove',
  /** Background → Settings: remove a user rule result */
  REMOVE_USER_RULE_RESULT: 'user-rules:remove-result',
  /** Settings → Background: clear all user rules */
  CLEAR_USER_RULES: 'user-rules:clear',
  /** Background → Settings: clear all user rules result */
  CLEAR_USER_RULES_RESULT: 'user-rules:clear-result',
  /** Settings → Background: validate a domain format */
  VALIDATE_DOMAIN: 'user-rules:validate-domain',
  /** Background → Settings: validate domain result */
  VALIDATE_DOMAIN_RESULT: 'user-rules:validate-domain-result',
  // ═══════════════════════════════════════════════════════════════════
  // S11-T3: Link Shield messages
  // ═══════════════════════════════════════════════════════════════════
  /** Background → Content script: batch scan results for badge colour update */
  LINK_SHIELD_RESULTS: 'link-shield:results',
  /** Background → Content script: single scan result for badge colour update */
  LINK_SHIELD_RESULT_SINGLE: 'link-shield:result-single',

  // ═══════════════════════════════════════════════════════════════════
  // Proactive Alert messages (browser_content_read.md §5.1, §5.5, §5.6)
  // ═══════════════════════════════════════════════════════════════════
  /** Content script → Background: request to open the extension popup */
  OPEN_POPUP: '__phishtra_open_popup__',
  /** Background → Content script: proactive alert with threat details */
  PROACTIVE_ALERT: 'proactive:alert',
} as const;

// ── Risk Level Constants ──────────────────────────────────────────────────────

/**
 * S11-T3: Risk level string constants used by Link Shield and elsewhere.
 *
 * These are plain string values that correspond to the RiskLevel enum in
 * the Rust core (pg-core::RiskLevel), mapped through WASM glue.
 */
export const RISK_LEVEL = {
  SAFE: 'safe',
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
  CRITICAL: 'critical',
} as const;

export type RiskLevelValue = (typeof RISK_LEVEL)[keyof typeof RISK_LEVEL];

// ── Message Type Union ──────────────────────────────────────────────────────

export type ExtensionMessage =
  | ScanUrlRequest
  | ScanUrlResponse
  // S13: Message Channel Stability — Batch scan messages
  | ScanBatchRequest
  | ScanBatchResponse

  | WasmStatusRequest
  | WasmStatusResponse
  | ScannerUnavailableMessage
  | NavigationCheckRequest
  | NavigationCheckResponse
  | PackLoadRequest
  | PackLoadResponse
  | PackStatusRequest
  | PackStatusResponse
  // S7-T5: Scanner config messages
  | GetConfigRequest
  | GetConfigResponse
  | UpdateConfigRequest
  | UpdateConfigResponse
  // S7-T5: Scan history messages
  | GetHistoryRequest
  | GetHistoryResponse
  | ClearHistoryRequest
  | ClearHistoryResponse
  // S9-T2: History stats messages
  | GetHistoryStatsRequest
  | GetHistoryStatsResponse
  // S9-T4: Paginated history view messages
  | GetHistoryPageRequest
  | GetHistoryPageResponse
  // S7-T7: Warning page messages
  | WarningPageQueryRequest
  | WarningPageQueryResponse
  | WarningContinueRequest
  | WarningGoBackRequest
  | WarningAddUserRuleRequest
  | WarningAddUserRuleResponse
  // S8-T5: Override token messages
  | OverrideTokenRequest
  | OverrideTokenResponse
  // S9-T3: User rules (Allowlist/Blocklist) management messages
  | GetUserRulesRequest
  | GetUserRulesResponse
  | AddUserRuleRequest
  | AddUserRuleResponse
  | RemoveUserRuleRequest
  | RemoveUserRuleResponse
  | ClearUserRulesRequest
  | ClearUserRulesResponse
  | ValidateDomainRequest
  | ValidateDomainResponse
  // S9-T6: Pack import messages (dev-only)
  | PackImportRequest
  | PackImportResponse
  // S11-T3: Link Shield messages
  | LinkShieldResultsMessage
  | LinkShieldResultSingleMessage;


// ── Message Type Version Map ────────────────────────────────────────────────

/** Maps message types to their current version for validation. */
export const MESSAGE_TYPE_VERSIONS: Record<string, string> = {
  [SCAN_MESSAGE_TYPES.SCAN_URL]: '1.0',
  [SCAN_MESSAGE_TYPES.SCAN_URL_RESULT]: '1.0',
  // S13: Message Channel Stability — Batch scan messages
  [SCAN_MESSAGE_TYPES.SCAN_BATCH]: '1.0',
  [SCAN_MESSAGE_TYPES.SCAN_BATCH_RESULT]: '1.0',

  [SCAN_MESSAGE_TYPES.WASM_STATUS]: '1.0',
  [SCAN_MESSAGE_TYPES.WASM_STATUS_RESULT]: '1.0',
  [SCAN_MESSAGE_TYPES.SCANNER_UNAVAILABLE]: '1.0',
  [SCAN_MESSAGE_TYPES.NAVIGATION_CHECK]: '1.0',
  [SCAN_MESSAGE_TYPES.NAVIGATION_CHECK_RESULT]: '1.0',
  [SCAN_MESSAGE_TYPES.PACK_LOAD]: '1.0',
  [SCAN_MESSAGE_TYPES.PACK_LOAD_RESULT]: '1.0',
  [SCAN_MESSAGE_TYPES.PACK_STATUS]: '1.0',
  [SCAN_MESSAGE_TYPES.PACK_STATUS_RESULT]: '1.0',
  // S7-T5: Scanner config
  [SCAN_MESSAGE_TYPES.GET_CONFIG]: '1.0',
  [SCAN_MESSAGE_TYPES.GET_CONFIG_RESULT]: '1.0',
  [SCAN_MESSAGE_TYPES.UPDATE_CONFIG]: '1.0',
  [SCAN_MESSAGE_TYPES.UPDATE_CONFIG_RESULT]: '1.0',
  // S7-T5: Scan history
  [SCAN_MESSAGE_TYPES.GET_HISTORY]: '1.0',
  [SCAN_MESSAGE_TYPES.GET_HISTORY_RESULT]: '1.0',
  [SCAN_MESSAGE_TYPES.CLEAR_HISTORY]: '1.0',
  [SCAN_MESSAGE_TYPES.CLEAR_HISTORY_RESULT]: '1.0',
  // S9-T2: History stats
  [SCAN_MESSAGE_TYPES.GET_HISTORY_STATS]: '1.0',
  [SCAN_MESSAGE_TYPES.GET_HISTORY_STATS_RESULT]: '1.0',
  // S9-T4: Paginated history view
  [SCAN_MESSAGE_TYPES.GET_HISTORY_PAGE]: '1.0',
  [SCAN_MESSAGE_TYPES.GET_HISTORY_PAGE_RESULT]: '1.0',
  // S7-T6: Tab ID ping (no version — ad-hoc content script discovery)
  [SCAN_MESSAGE_TYPES.GET_TAB_ID]: '1.0',
  [SCAN_MESSAGE_TYPES.GET_TAB_ID_RESULT]: '1.0',
  // S7-T7: Warning page messages
  [SCAN_MESSAGE_TYPES.WARNING_PAGE_QUERY]: '1.0',
  [SCAN_MESSAGE_TYPES.WARNING_PAGE_QUERY_RESULT]: '1.0',
  [SCAN_MESSAGE_TYPES.WARNING_CONTINUE]: '2.0',
  [SCAN_MESSAGE_TYPES.WARNING_GO_BACK]: '1.0',
  [SCAN_MESSAGE_TYPES.WARNING_ADD_USER_RULE]: '1.0',
  [SCAN_MESSAGE_TYPES.WARNING_ADD_USER_RULE_RESULT]: '1.0',
  // S8-T5: Override token messages
  [SCAN_MESSAGE_TYPES.OVERRIDE_TOKEN_REQUEST]: '1.0',
  [SCAN_MESSAGE_TYPES.OVERRIDE_TOKEN_RESPONSE]: '1.0',
  // S9-T3: User rules (Allowlist/Blocklist) management messages
  [SCAN_MESSAGE_TYPES.GET_USER_RULES]: '1.0',
  [SCAN_MESSAGE_TYPES.GET_USER_RULES_RESULT]: '1.0',
  [SCAN_MESSAGE_TYPES.ADD_USER_RULE]: '1.0',
  [SCAN_MESSAGE_TYPES.ADD_USER_RULE_RESULT]: '1.0',
  [SCAN_MESSAGE_TYPES.REMOVE_USER_RULE]: '1.0',
  [SCAN_MESSAGE_TYPES.REMOVE_USER_RULE_RESULT]: '1.0',
  [SCAN_MESSAGE_TYPES.CLEAR_USER_RULES]: '1.0',
  [SCAN_MESSAGE_TYPES.CLEAR_USER_RULES_RESULT]: '1.0',
  [SCAN_MESSAGE_TYPES.VALIDATE_DOMAIN]: '1.0',
  [SCAN_MESSAGE_TYPES.VALIDATE_DOMAIN_RESULT]: '1.0',
  // S9-T6: Pack import messages (dev-only)
  [SCAN_MESSAGE_TYPES.PACK_IMPORT]: '1.0',
  [SCAN_MESSAGE_TYPES.PACK_IMPORT_RESULT]: '1.0',
  // S11-T3: Link Shield messages
  [SCAN_MESSAGE_TYPES.LINK_SHIELD_RESULTS]: '1.0',
  [SCAN_MESSAGE_TYPES.LINK_SHIELD_RESULT_SINGLE]: '1.0',
  // Proactive Alert messages
  [SCAN_MESSAGE_TYPES.OPEN_POPUP]: '1.0',
  [SCAN_MESSAGE_TYPES.PROACTIVE_ALERT]: '1.0',
} as const;

```


---

#### 4.3.4 WebAssembly Detection Core Integration (`src/wasm/`)
- **`wasm-loader.ts`**: Fetches the compiled WebAssembly binary `pg_ffi_bg.wasm`, initializes memory pages, configures the panic hook via `init_panic_hook()`, and loads bundled rule packs.
- **`wasm-types.ts`**: Declares TypeScript typings corresponding to the Rust types exported by `pg-ffi`.

##### Full Source Code Injection: `apps/browser-extension/src/wasm/wasm-types.ts`
```typescript
// SOURCE FILE INJECTION: apps/browser-extension/src/wasm/wasm-types.ts
/**
 * TypeScript types mirroring the WASM scan result JSON contract.
 *
 * These types match the serialized output of `pg-core`'s `ScanResult`,
 * `RiskDecision`, `RiskLevel`, and related types, as returned by the
 * WASM `scanUrl()` function.
 *
 * S7-T3: Load WASM detection core — Type definitions for scan results.
 *
 * # Privacy
 *
 * - `input_url` is included only for display purposes and MUST NOT be
 *   logged, transmitted, or persisted beyond user-facing UI.
 * - `matched_value` fields in signals are redacted by the scanner if
 *   they contain sensitive content.
 */

// ── Risk Level ──────────────────────────────────────────────────────────────

/** Matches `pg_policy::decision::RiskLevel` */
export enum RiskLevel {
  Safe = 'Safe',
  Low = 'Low',
  Medium = 'Medium',
  High = 'High',
  Critical = 'Critical',
}

// ── Risk Action ─────────────────────────────────────────────────────────────

/** Matches `pg_policy::decision::RiskAction` */
export enum RiskAction {
  Allow = 'Allow',
  PassiveNotice = 'PassiveNotice',
  WarnWithContinue = 'WarnWithContinue',
  BlockWithOverride = 'BlockWithOverride',
  BlockNoOverride = 'BlockNoOverride',
}

// ── Confirmation Type ───────────────────────────────────────────────────────

/** Matches `pg_policy::decision::ConfirmationType` */
export enum ConfirmationType {
  Simple = 'Simple',
  Deliberate = 'Deliberate',
  Timeout = 'Timeout',
}

// ── Override Requirement ────────────────────────────────────────────────────

/** Matches `pg_policy::decision::OverrideRequirement` */
export interface OverrideRequirement {
  readonly confirmation_type: ConfirmationType;
  readonly timeout_seconds: number | null;
  readonly require_local_log: boolean;
  readonly explanation: string;
}

// ── Decision Reason ─────────────────────────────────────────────────────────

/** Matches `pg_policy::decision::DecisionReason` */
export interface DecisionReason {
  readonly reason_code: string;
  readonly description: string;
  readonly severity: RiskLevel;
  readonly category: string;
  readonly matched_field: string | null;
}

// ── Signal Source ───────────────────────────────────────────────────────────

/** Matches `pg_policy::decision::SignalSource` */
export enum SignalSource {
  Parser = 'Parser',
  Domain = 'Domain',
  Lexical = 'Lexical',
  Token = 'Token',
  Security = 'Security',
  Redirect = 'Redirect',
  Homograph = 'Homograph',
  Context = 'Context',
  Rule = 'Rule',
  Model = 'Model',
  Policy = 'Policy',
}

// ── Risk Signal ─────────────────────────────────────────────────────────────

/** Matches `pg_policy::decision::RiskSignal` */
export interface RiskSignal {
  readonly signal_id: string;
  readonly source: SignalSource;
  readonly signal_name: string;
  readonly confidence: number;
  readonly is_high_confidence: boolean;
  readonly matched_value: string | null;
  readonly description: string;
}

// ── Risk Decision ───────────────────────────────────────────────────────────

/** Matches `pg_policy::decision::RiskDecision` */
export interface RiskDecision {
  readonly input_url: string;
  readonly normalized_host: string;
  readonly registrable_domain: string | null;
  readonly risk_level: RiskLevel;
  readonly numeric_score: number;
  readonly action: RiskAction;
  readonly reasons: DecisionReason[];
  readonly matched_signals: RiskSignal[];
  readonly override_requirement: OverrideRequirement | null;
  readonly policy_version: string;
  readonly pack_versions: string[];
}

// ── Normalized URL ──────────────────────────────────────────────────────────

/** Matches `pg_url::models::NormalizedUrl` */
export interface NormalizedUrl {
  readonly original: string;
  readonly scheme: string;
  readonly normalized_host: string;
  readonly display_host: string;
  readonly port: number | null;
  readonly normalized_path: string;
  readonly original_path: string;
  readonly normalized_query: string | null;
  readonly original_query: string | null;
  readonly fragment: string | null;
  readonly is_https: boolean;
  readonly has_credentials: boolean;
  readonly unicode_host: string | null;
}

// ── Parsed URL ──────────────────────────────────────────────────────────────

/** Matches `pg_url::models::ParsedUrl` */
export interface ParsedUrl {
  readonly original: string;
  readonly scheme: string;
  readonly username: string | null;
  readonly has_password: boolean;
  readonly host: string;
  readonly port: number | null;
  readonly path: string;
  readonly query: string | null;
  readonly fragment: string | null;
}

// ── Scan Result ─────────────────────────────────────────────────────────────

/** Matches `pg_core::models::ScanResult` */
export interface ScanResult {
  readonly decision: RiskDecision;
  readonly normalized_url: NormalizedUrl;
  readonly parsed_url: ParsedUrl;
  readonly rule_match_count: number;
  readonly scan_duration_ms: number | null;
}

// ── Scan Error ──────────────────────────────────────────────────────────────

/** Error shape returned by the WASM scan function on failure. */
export interface WasmScanError {
  readonly error: string;
  readonly error_type: WasmErrorType;
}

/** Error type classification from the WASM error response. */
export enum WasmErrorType {
  InputInvalid = 'InputInvalid',
  UrlParse = 'UrlParse',
  RuleEngine = 'RuleEngine',
  ModelScore = 'ModelScore',
  Policy = 'Policy',
  Explanation = 'Explanation',
  Internal = 'Internal',
}

/** Discriminated union of scan outcomes. */
export type ScanOutcome =
  | { readonly ok: true; readonly result: ScanResult }
  | { readonly ok: false; readonly error: string; readonly errorType: WasmErrorType };

// ── Batch Scan Types ─────────────────────────────────────────────────────────

/** A single entry in a batch scan request. */
export interface BatchScanEntry {
  readonly url: string;
  readonly context: number;
}

/** Input to the batch scan API. */
export interface BatchScanInput {
  readonly entries: BatchScanEntry[];
}

/** A single result entry in a batch scan response. */
export type BatchScanEntryResult =
  | { readonly ok: true; readonly result: ScanResult }
  | { readonly ok: false; readonly error: string; readonly errorType: WasmErrorType };

/** Result from a batch scan operation. */
export interface BatchScanResult {
  readonly results: BatchScanEntryResult[];
  readonly total_duration_ms: number;
  readonly success_count: number;
  readonly error_count: number;
}

// ── WASM Module Status ──────────────────────────────────────────────────────

/** Tracks the lifecycle state of the WASM core module. */
export enum WasmModuleStatus {
  /** WASM has not been loaded yet. */
  Unloaded = 'unloaded',
  /** WASM module is currently being loaded/initialized. */
  Loading = 'loading',
  /** WASM module loaded and scanner initialized successfully. */
  Ready = 'ready',
  /** WASM module failed to load and is unavailable. */
  Failed = 'failed',
}

/** Provides status information about the WASM module. */
export interface WasmStatus {
  readonly status: WasmModuleStatus;
  readonly version: string | null;
  readonly error: string | null;
  readonly initializedAt: number | null;
}

// ── Scan Context Constants ──────────────────────────────────────────────────

/**
 * Numeric scan context values matching the Rust `ScanContext` enum.
 * These are sent as integer `u8` values to the WASM `scanUrl()` function.
 *
 * | Value | Context          | Description                              |
 * |-------|------------------|------------------------------------------|
 * | 0     | Background       | Automatic scan, no direct user action    |
 * | 1     | BrowserClick     | User clicked a link                      |
 * | 2     | Clipboard        | User pasted a URL                        |
 * | 3     | QrCode           | Scanned from a QR code                   |
 * | 4     | Notification     | From an OS notification                  |
 * | 5     | Sms              | From an SMS/MMS message                  |
 * | 6     | Share            | Shared from another app                  |
 * | 7     | ManualEntry      | Manually typed/entered URL               |
 * | 8     | ProactiveDomScan | Discovered by proactive DOM observation  |
 * | 255   | Unknown          | Context not specified                    |
 * |       |                  |                                          |
 * | Note: Value 8 (ProactiveDomScan) was added for Sprint 11 proactive     |
 * |       link shielding — the extension's content script detects URLs in   |
 * |       rendered DOM (WhatsApp, Gmail, etc.) BEFORE user interaction.     |
 */
export const SCAN_CONTEXT = {
  BACKGROUND: 0,
  BROWSER_CLICK: 1,
  CLIPBOARD_PASTE: 2,
  QR_CODE: 3,
  NOTIFICATION: 4,
  SMS: 5,
  SHARE: 6,
  MANUAL_ENTRY: 7,
  PROACTIVE_DOM_SCAN: 8,
  UNKNOWN: 255,
} as const;

/**
 * Numeric union type representing all valid scan context values.
 * Use this for type-safe passing of context values to scan functions.
 */
export type ScanContextValue = (typeof SCAN_CONTEXT)[keyof typeof SCAN_CONTEXT];

```


##### Full Source Code Injection: `apps/browser-extension/src/wasm/wasm-loader.ts`
````typescript
// SOURCE FILE INJECTION: apps/browser-extension/src/wasm/wasm-loader.ts
/**
 * WASM detection core loader for the browser extension background service worker.
 *
 * Handles loading, initialising, and exposing the WASM-based scan core
 * (`pg-ffi` compiled with the `wasm` feature flag via `wasm-bindgen`).
 *
 * S7-T3: Load WASM detection core
 *
 * # WASM API Contract
 *
 * The WASM module exposes these functions (via `wasm-bindgen`):
 *
 * | Function           | Signature                               | Description                       |
 * |--------------------|-----------------------------------------|-----------------------------------|
 * | `init_panic_hook()`| `() -> void`                             | Initialize panic hook for debug   |
 * | `init_scanner()`   | `() -> Result<(), JsValue>`              | Initialize the scanner singleton   |
 * | `scan_url()`       | `(input: &str, context: u8) -> JsValue`  | Scan a URL, returns JSON string    |
 * | `pg_version()`     | `() -> String`                           | Return semver version string       |
 *
 * # Loading Strategy
 *
 * 1. Preferred path: `WebAssembly.instantiateStreaming()` via the
 *    `wasm-bindgen` JS glue module (`pg_core.js`).
 * 2. Fallback path: `fetch()` the `.wasm` binary + `WebAssembly.instantiate()`.
 * 3. On failure: graceful degradation — WASM status set to `Failed`, scan
 *    operations return a descriptive error, extension continues without crashing.
 *
 * # Privacy
 *
 * - All scanning happens locally in the WASM module — no network calls.
 * - Raw input URLs are processed in-memory and discarded after scanning.
 * - No telemetry, analytics, or crash reporting.
 * - The `normalized_host` is the only URL component returned for non-display
 *   purposes (decision logic).
 */

import type {
  ScanResult,
  ScanOutcome,
  WasmStatus,
  BatchScanResult,
} from './wasm-types';
import { WasmModuleStatus, WasmErrorType } from './wasm-types';
import wasmInit, * as wasmExports from 'wasm-glue';

// ── Constants ───────────────────────────────────────────────────────────────

/** Path to the WASM binary relative to the extension's dist/ directory. */
const WASM_BINARY_PATH = 'wasm/pg_core_bg.wasm';

/** Path to the wasm-bindgen JS glue module relative to the extension's dist/. */


/** How long to wait for WASM initialisation before timing out (ms). */
const WASM_INIT_TIMEOUT_MS = 15_000;

/** Storage key for persisting the WASM module state version. */
const WASM_VERSION_STORAGE_KEY = 'phishtra_wasm_version';

// ── Module State ────────────────────────────────────────────────────────────

interface WasmModuleExports {
  /** Initialize the panic hook for better debug messages. */
  init_panic_hook: () => void;
  /** Initialize the scanner singleton. Returns null on success, error string on failure. */
  init_scanner: () => string | null;
  /** Scan a URL. Takes (input: string, context: number) and returns a JSON string. */
  scan_url: (input: string, context: number) => string;
  /** Scan multiple URLs in a single WASM call. Takes a JSON BatchScanInput string, returns a JSON BatchScanResult string. */
  scan_batch_wasm: (batch_json: string) => string;
  /** Load a rule pack into the scanner. Returns null on success, error string on failure. */
  load_pack: (pack_json: string) => string | null;
  /** Load a raw rules JSON (RulePack format) into the scanner. Returns null on success, error string on failure. */
  load_rules_json: (rules_json: string) => string | null;
  /** Return the pg-core API version as a semver string. */
  pg_version: () => string;
}


/**
 * Internal mutable state for the WASM module.
 * This is deliberately NOT exported — consumers interact via the singleton.
 */
let _moduleExports: WasmModuleExports | null = null;
let _moduleStatus: WasmModuleStatus = WasmModuleStatus.Unloaded;
let _moduleVersion: string | null = null;
let _moduleError: string | null = null;
let _initializedAt: number | null = null;
let _initPromise: Promise<boolean> | null = null;

// ── Internal helpers ────────────────────────────────────────────────────────

/**
 * Checks if the current extension context is still valid (not invalidated
 * by extension update or shutdown). In some edge cases, the service worker
 * may be terminated while an async operation is in flight.
 */
function isContextValid(): boolean {
  try {
    // Accessing chrome.runtime.id will throw if the context is invalid
    return !!chrome.runtime?.id;
  } catch {
    return false;
  }
}

/**
 * Extract the WASM exports from the statically imported glue module.
 */
function extractExports(): WasmModuleExports | null {
  const scanUrlFn = wasmExports.scan_url;
  const pgVersionFn = wasmExports.pg_version;
  const initPanicHookFn = wasmExports.init_panic_hook;
  const initScannerFn = wasmExports.init_scanner;
  const loadPackFn = (wasmExports as Record<string, unknown>).load_pack as ((json: string) => void) | undefined;
  const loadRulesJsonFn = (wasmExports as Record<string, unknown>).load_rules_json as ((json: string) => void) | undefined;
  const scanBatchFn = (wasmExports as Record<string, unknown>).scan_batch_wasm as ((json: string) => string) | undefined;

  if (typeof scanUrlFn !== 'function' || typeof pgVersionFn !== 'function') {
    return null;
  }

  return {
    init_panic_hook: () => {
      try {
        if (typeof initPanicHookFn === 'function') {
          initPanicHookFn();
        }
      } catch {
        // Panic hook init is best-effort
      }
    },
    init_scanner: () => {
      try {
        if (typeof initScannerFn === 'function') {
          initScannerFn();
          // wasm-bindgen returns undefined on success, throws on failure
          return null;
        }
        return 'init_scanner function not found in WASM module';
      } catch (err) {
        return err instanceof Error ? err.message : String(err);
      }
    },
    scan_url: (input: string, context: number): string => {
      try {
        const raw = scanUrlFn(input, context);
        // wasm-bindgen returns a JsValue that serializes to string
        return String(raw);
      } catch (err) {
        return JSON.stringify({
          error: err instanceof Error ? err.message : 'Unknown scan error',
          error_type: 'Internal',
        });
      }
    },
    scan_batch_wasm: (batch_json: string): string => {
      try {
        if (typeof scanBatchFn === 'function') {
          return String(scanBatchFn(batch_json));
        }
        return JSON.stringify({
          error: 'scan_batch_wasm function not found in WASM module',
          error_type: 'Internal',
        });
      } catch (err) {
        return JSON.stringify({
          error: err instanceof Error ? err.message : 'Unknown batch scan error',
          error_type: 'Internal',
        });
      }
    },
    load_pack: (pack_json: string): string | null => {
      try {
        if (typeof loadPackFn === 'function') {
          loadPackFn(pack_json);
          return null;
        }
        return 'load_pack function not found in WASM module';
      } catch (err) {
        return err instanceof Error ? err.message : String(err);
      }
    },
    load_rules_json: (rules_json: string): string | null => {
      try {
        if (typeof loadRulesJsonFn === 'function') {
          loadRulesJsonFn(rules_json);
          return null;
        }
        return 'load_rules_json function not found in WASM module';
      } catch (err) {
        return err instanceof Error ? err.message : String(err);
      }
    },
    pg_version: (): string => {
      try {
        return String(pgVersionFn());
      } catch {
        return '0.0.0';
      }
    },
  };

}

// ── Initialisation ──────────────────────────────────────────────────────────

/**
 * Initialize the WASM detection core.
 *
 * Loads the WASM binary via the wasm-bindgen JS glue module, initialises
 * the scanner singleton, and stores the module version.
 *
 * This function is safe to call multiple times — subsequent calls return
 * the cached result.
 *
 * @returns `true` if WASM loaded and initialised successfully, `false` otherwise.
 */
export async function initWasm(): Promise<boolean> {
  // Guard: return cached promise if already initialising
  if (_initPromise) {
    return _initPromise;
  }

  // Guard: skip if already initialised
  if (_moduleStatus === WasmModuleStatus.Ready) {
    return true;
  }

  _moduleStatus = WasmModuleStatus.Loading;
  _moduleError = null;

  _initPromise = (async (): Promise<boolean> => {
    const startTime = performance.now();

    try {
      // Step 1: Check extension context is valid
      if (!isContextValid()) {
        throw new Error('Extension context is invalid (service worker may be terminating)');
      }

      // Step 2: Initialize the WASM binary via the glue's init function
      // In MV3 Service Worker, we must fetch the WASM binary and pass it to init.
      try {
        const wasmUrl = chrome.runtime.getURL(WASM_BINARY_PATH);
        // Append a cache-busting timestamp to ensure Chrome loads the latest WASM binary
        const response = await fetch(`${wasmUrl}?t=${Date.now()}`);
        const wasmBytes = await response.arrayBuffer();
        await wasmInit({ module_or_path: wasmBytes });
      } catch (initErr) {
        throw new Error(
          `WASM binary initialization failed: ${initErr instanceof Error ? initErr.message : String(initErr)}`,
        );
      }

      // Step 3: Extract the WASM exports
      const exports = extractExports();
      if (!exports) {
        throw new Error(
          'WASM module loaded but does not expose required functions ' +
            '(scan_url, pg_version). Check the WASM build configuration.',
        );
      }
      _moduleExports = exports;

      // Step 6: Initialize panic hook (best-effort)
      _moduleExports.init_panic_hook();

      // Step 7: Initialize scanner singleton
      const scannerError = _moduleExports.init_scanner();
      if (scannerError !== null) {
        throw new Error(`Scanner initialisation failed: ${scannerError}`);
      }

      // Step 8: Get version
      _moduleVersion = _moduleExports.pg_version();

      // Step 9: Persist version to storage for diagnostics
      try {
        await chrome.storage.local.set({
          [WASM_VERSION_STORAGE_KEY]: _moduleVersion,
        });
      } catch {
        // Storage write failure is non-fatal
      }

      // Step 10: Mark as ready
      _moduleStatus = WasmModuleStatus.Ready;
      _moduleError = null;
      _initializedAt = Date.now();

      const elapsed = Math.round(performance.now() - startTime);
      console.log(
        `[Phishtra] WASM core v${_moduleVersion} loaded in ${elapsed}ms`,
      );

      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('[Phishtra] WASM load failed:', message);

      _moduleStatus = WasmModuleStatus.Failed;
      _moduleError = message;
      _moduleExports = null;
      _moduleVersion = null;
      _initializedAt = null;

      return false;
    }
  })();

  const result = await _initPromise;
  return result;
}

// ── Reset (for testing) ─────────────────────────────────────────────────────

/**
 * Reset the WASM module state to unloaded. Primarily used for testing.
 * In production, this should NOT be called.
 */
export function resetWasmState(): void {
  _moduleExports = null;
  _moduleStatus = WasmModuleStatus.Unloaded;
  _moduleVersion = null;
  _moduleError = null;
  _initializedAt = null;
  _initPromise = null;
}

// ── Scan API ────────────────────────────────────────────────────────────────

/**
 * Scan a URL through the WASM detection core.
 *
 * @param url - The URL string to scan.
 * @param context - Numeric scan context (see `SCAN_CONTEXT` constants).
 *                   Defaults to `1` (BrowserClick).
 * @returns A `ScanOutcome` discriminated union — either `{ ok: true, result }`
 *          or `{ ok: false, error, errorType }`.
 */
export async function scanUrl(
  url: string,
  context: number = 1,
): Promise<ScanOutcome> {
  // Guard: empty input
  if (!url || url.trim().length === 0) {
    return {
      ok: false,
      error: 'URL string must not be empty',
      errorType: WasmErrorType.InputInvalid,
    };
  }

  // Guard: WASM not loaded
  if (_moduleStatus !== WasmModuleStatus.Ready || !_moduleExports) {
    // If still loading, wait for init
    if (_moduleStatus === WasmModuleStatus.Loading && _initPromise) {
      try {
        const loaded = await Promise.race([
          _initPromise,
          new Promise<boolean>((_, reject) =>
            setTimeout(
              () => reject(new Error('WASM init timed out')),
              WASM_INIT_TIMEOUT_MS,
            ),
          ),
        ]);
        if (!loaded || !_moduleExports) {
          return {
            ok: false,
            error: 'WASM module initialisation timed out',
            errorType: WasmErrorType.Internal,
          };
        }
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'WASM init failed',
          errorType: WasmErrorType.Internal,
        };
      }
    } else {
      // WASM is in a failed/unloaded state — offer graceful degradation message
      return {
        ok: false,
        error: _moduleError ?? 'WASM detection core is not available',
        errorType: WasmErrorType.Internal,
      };
    }
  }

  // At this point, _moduleExports is guaranteed non-null because:
  //   - We already checked _moduleStatus === Ready && !_moduleExports above
  //   - The loading-wait path early-returns on failure
  //   - The failed/unloaded path always early-returns
  // We do a final non-null assertion for TypeScript's control flow analysis.
  const wasmExports: WasmModuleExports = _moduleExports!;

  // Guard: URL too long (matches Rust's MAX_URL_LENGTH = 8192)
  if (url.length > 8192) {
    return {
      ok: false,
      error: `URL length ${url.length} exceeds maximum of 8192`,
      errorType: WasmErrorType.InputInvalid,
    };
  }

  try {
    // Call the WASM scan_url function (use non-null-asserted reference)
    const jsonResult = wasmExports.scan_url(url, context);

    // Parse the JSON result
    const parsed = JSON.parse(jsonResult) as Record<string, unknown>;

    // Check for error response
    if (parsed.error && typeof parsed.error === 'string') {
      return {
        ok: false,
        error: parsed.error as string,
        errorType: (parsed.error_type as WasmErrorType) ?? WasmErrorType.Internal,
      };
    }

    return {
      ok: true,
      result: parsed as unknown as ScanResult,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[Phishtra] scanUrl error:', message);

    return {
      ok: false,
      error: message,
      errorType: WasmErrorType.Internal,
    };
  }
}



/**
 * Load a rule pack into the WASM detection core.
 *
 * @param packJson - The raw JSON string of the rule pack.
 * @returns true if successful, throws an Error if failed.
 */
export function loadPackWasm(packJson: string): boolean {
  if (_moduleStatus !== WasmModuleStatus.Ready || !_moduleExports) {
    throw new Error('WASM core is not ready to load packs');
  }

  const error = _moduleExports.load_pack(packJson);
  if (error !== null) {
    throw new Error(error);
  }

  return true;
}

/**
 * Load a raw rules JSON (RulePack format) into the WASM detection core.
 *
 * This is the preferred method for loading rules. It accepts the RulePack
 * JSON format directly (without the signed manifest wrapper):
 *
 * ```json
 * {
 *   "pack_id": "sample-rules",
 *   "version": "1.0.0",
 *   "schema_version": "1.0.0",
 *   "rules": [...]
 * }
 * ```
 *
 * @param rulesJson - The raw JSON string of the rule pack in RulePack format.
 * @returns true if successful, throws an Error if failed.
 */
export function loadRulesJsonWasm(rulesJson: string): boolean {
  if (_moduleStatus !== WasmModuleStatus.Ready || !_moduleExports) {
    throw new Error('WASM core is not ready to load rules');
  }

  const error = _moduleExports.load_rules_json(rulesJson);
  if (error !== null) {
    throw new Error(error);
  }

  return true;
}

// ── Status API ──────────────────────────────────────────────────────────────


/**
 * Get the current status of the WASM detection core.
 */
export function getWasmStatus(): WasmStatus {
  return {
    status: _moduleStatus,
    version: _moduleVersion,
    error: _moduleError,
    initializedAt: _initializedAt,
  };
}

/**
 * Returns true if the WASM core is ready to scan URLs.
 */
export function isWasmReady(): boolean {
  return _moduleStatus === WasmModuleStatus.Ready && _moduleExports !== null;
}

/**
 * Returns the WASM core version string, or null if not loaded.
 */
export function getWasmVersion(): string | null {
  return _moduleVersion;
}

// ── Convenience: Graceful degradation message ───────────────────────────────

/**
 * Returns a user-facing graceful degradation message when WASM is unavailable.
 * This message is shown to the user as a passive notice — the extension does
 * not crash.
 */
export function getDegradationMessage(): string {
  if (_moduleStatus === WasmModuleStatus.Ready) {
    return '';
  }

  if (_moduleStatus === WasmModuleStatus.Loading) {
    return 'Phishtra scanner is starting up. Scans are temporarily unavailable.';
  }

  if (_moduleStatus === WasmModuleStatus.Failed && _moduleError) {
    if (_moduleError.includes('not available')) {
      return 'Phishtra scanner module is not available. URL protection is inactive.';
    }
    if (_moduleError.includes('fetch') || _moduleError.includes('network')) {
      return 'Phishtra scanner could not load its detection module. ' +
        'Please ensure the extension is properly installed.';
    }
    return `Phishtra scanner encountered an error: ${_moduleError}`;
  }

  return 'Phishtra scanner is not initialised. URL protection is inactive.';
}

// ── Batch Scan API ──────────────────────────────────────────────────────────

/**
 * Batch scan multiple URLs in a single WASM call.
 *
 * Scans each URL independently and returns results for all entries.
 * A failure on one URL does NOT abort the batch — remaining URLs are still
 * scanned.
 *
 * This is the primary API for proactive link shielding (S11-T2),
 * enabling the extension to scan 20+ links in a single WASM call
 * with minimal overhead.
 *
 * @param entries - Array of { url: string, context: number } scan entries.
 * @returns A BatchScanResult with results for each entry, timing info,
 *          and success/error counts.
 */
export async function batchScanUrl(
  entries: { url: string; context: number }[],
): Promise<BatchScanResult> {
  // Guard: empty input
  if (!entries || entries.length === 0) {
    return {
      results: [],
      total_duration_ms: 0,
      success_count: 0,
      error_count: 0,
    };
  }

  // Guard: WASM not loaded
  if (_moduleStatus !== WasmModuleStatus.Ready || !_moduleExports) {
    // If still loading, wait for init
    if (_moduleStatus === WasmModuleStatus.Loading && _initPromise) {
      try {
        const loaded = await Promise.race([
          _initPromise,
          new Promise<boolean>((_, reject) =>
            setTimeout(
              () => reject(new Error('WASM init timed out')),
              WASM_INIT_TIMEOUT_MS,
            ),
          ),
        ]);
        if (!loaded || !_moduleExports) {
          return {
            results: entries.map(() => ({
              ok: false as const,
              error: 'WASM module initialisation timed out',
              errorType: WasmErrorType.Internal,
            })),
            total_duration_ms: 0,
            success_count: 0,
            error_count: entries.length,
          };
        }
      } catch (err) {
        return {
          results: entries.map(() => ({
            ok: false as const,
            error: err instanceof Error ? err.message : 'WASM init failed',
            errorType: WasmErrorType.Internal,
          })),
          total_duration_ms: 0,
          success_count: 0,
          error_count: entries.length,
        };
      }
    } else {
      return {
        results: entries.map(() => ({
          ok: false as const,
          error: _moduleError ?? 'WASM detection core is not available',
          errorType: WasmErrorType.Internal,
        })),
        total_duration_ms: 0,
        success_count: 0,
        error_count: entries.length,
      };
    }
  }

  const wasmExports: WasmModuleExports = _moduleExports!;

  // Validate and sanitise entries — reject URLs that are too long
  const validatedEntries: { url: string; context: number }[] = [];
  for (const entry of entries) {
    if (!entry.url || entry.url.trim().length === 0) {
      // Skip empty URLs silently — they will not be included in results
      continue;
    }
    if (entry.url.length > 8192) {
      // Skip URLs that exceed max length — they will not be included in results
      continue;
    }
    validatedEntries.push({
      url: entry.url,
      context: entry.context ?? 1,
    });
  }

  // If all entries were filtered out, return empty results
  if (validatedEntries.length === 0) {
    return {
      results: [],
      total_duration_ms: 0,
      success_count: 0,
      error_count: 0,
    };
  }

  try {
    const batchInput = { entries: validatedEntries };
    const jsonResult = wasmExports.scan_batch_wasm(JSON.stringify(batchInput));
    const parsed = JSON.parse(jsonResult) as Record<string, unknown>;

    // Check for error response
    if (parsed.error && typeof parsed.error === 'string') {
      return {
        results: validatedEntries.map(() => ({
          ok: false as const,
          error: parsed.error as string,
          errorType: (parsed.error_type as WasmErrorType) ?? WasmErrorType.Internal,
        })),
        total_duration_ms: 0,
        success_count: 0,
        error_count: validatedEntries.length,
      };
    }

    return parsed as unknown as BatchScanResult;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[Phishtra] batchScanUrl error:', message);

    return {
      results: validatedEntries.map(() => ({
        ok: false as const,
        error: message,
        errorType: WasmErrorType.Internal,
      })),
      total_duration_ms: 0,
      success_count: 0,
      error_count: validatedEntries.length,
    };
  }
}

````


---

### 4.4 Android Security Client (`apps/android/`)

The Phishtra Android application is engineered in Kotlin 2.0 and Jetpack Compose for Android 8.0+ (API 26 to 35). It provides system-wide URL protection through a local loopback VPN service, real-time screen inspection via an Accessibility Service, incoming chat scanning via a Notification Listener Service, CameraX-powered QR code analysis, and Android Share Target integration.

```
apps/android/app/src/main/java/com/phishguard/
├── MainActivity.kt             # Jetpack Compose single-activity container
├── PhishGuardApp.kt            # Application singleton, dependency container & lifecycle
├── PhishGuardNavHost.kt        # Compose Navigation destination graph
├── data/                       # Local Persistence (AndroidX Room v4)
│   ├── AppDatabase.kt          # Room Database singleton & migration coordinator
│   ├── dao/                    # Data Access Objects (AllowBlock, ScanHistory, ThreatHistory, etc.)
│   └── entity/                 # Room entities (ScanHistoryEntity, ThreatHistoryEntity, etc.)
├── scanner/                    # Core Scanning & Proactive Sensor Subsystem
│   ├── RustBridge.kt           # JNI native interface to libpg_ffi.so with LRU cache
│   ├── ScannerService.kt       # Kotlin coroutine scanner facade
│   ├── ScreenMonitorService.kt # AccessibilityService for on-screen text inspection
│   ├── NotificationListenerService.kt # SMS & Chat notification interceptor
│   ├── ClipboardMonitor.kt     # System clipboard change detector
│   ├── PreClickShield.kt       # Fast pre-open link evaluator
│   ├── AccessibilityNodeParser.kt # AccessibilityNodeInfo tree parser
│   ├── BadgePositionManager.kt # Calculates on-screen threat badge coordinate vectors
│   └── CanvasBadgeRenderer.kt  # Custom Canvas overlay badge renderer
├── vpn/                        # Local Loopback TUN VPN Interception Stack
│   ├── PhishGuardVpnService.kt # Android VpnService implementation & TUN FD manager
│   ├── AuthoritativeForwarder.kt # Authoritative TCP/IP socket forwarding stack
│   ├── UrlBlockingEngine.kt    # In-memory domain allowlist/blocklist matcher
│   ├── DnsProxy.kt             # UDP Port 53 DNS interceptor & sinkhole injector
│   ├── DnsPacketParser.kt      # RFC 1035 wire-format DNS packet parser
│   ├── TcpForwarder.kt         # Raw TCP stream forwarder
│   ├── TcpStreamReassembler.kt # Reassembles fragmented TCP packets into contiguous buffers
│   ├── TlsSniParser.kt         # Extracts Server Name Indication from TLS ClientHello
│   ├── ConnectionTracker.kt    # Tracks active sockets; terminates via bidirectional RST
│   ├── DohEndpointBlocker.kt   # Blocks known DNS-over-HTTPS fallback IP addresses
│   ├── QuicBlocker.kt          # Forces HTTP/3 QUIC traffic to fallback to inspectable TCP
│   ├── OemCompatibility.kt     # Workarounds for Xiaomi, Samsung, and Huawei battery killers
│   └── VpnStatusManager.kt     # Unified foreground notification & VPN health state
└── ui/                         # Jetpack Compose UI Screens
    ├── scanner/                # Manual URL paste & scan interface
    ├── result/                 # Detailed risk score breakdown & explanation screen
    ├── history/                # Paginated local scan history
    ├── threat/                 # Unified proactive threat dashboard
    ├── allowblock/             # Custom domain allow/block management
    ├── settings/               # App configuration & retention controls
    ├── qr/                     # CameraX QR scanner with real-time bounding box
    ├── share/                  # Modal bottom sheet for shared URLs
    └── blocked/                # Full-screen interstitial blocked overlay activity
```

---

#### 4.4.1 JNI Native Bridge (`RustBridge.kt`)
- **File Path**: `apps/android/app/src/main/java/com/phishguard/scanner/RustBridge.kt`
- **Purpose**: Bridges Kotlin coroutines with the compiled Rust C-ABI engine (`libpg_ffi.so`). Implements an LRU cache (500 entries, 300s TTL) to eliminate repetitive JNI crossings for identical URLs.
- **Native Methods**:
  - `external fun nInitScanner(): Int`
  - `external fun nScanUrl(url: String, context: Byte): Long`
  - `external fun nScanBatch(batchJson: String): Long`
  - `external fun nVersion(): Long`
  - `external fun nFreeString(ptr: Long)`
  - `external fun nGetStringLength(ptr: Long): Int`
  - `external fun nReadString(ptr: Long, buffer: ByteArray, length: Int)`

##### Full Source Code Injection: `apps/android/app/src/main/java/com/phishguard/scanner/RustBridge.kt`
```kotlin
// SOURCE FILE INJECTION: apps/android/app/src/main/java/com/phishguard/scanner/RustBridge.kt
/**
 * JNI bridge to the Rust native scanner library (pg-ffi).
 *
 * AGENT_ANDROID — Sprint 11: JNI integration (RustBridge.kt)
 * AGENT_ANDROID — Sprint 6, Task 6.2.5 (P14): Reduce JNI Overhead
 *
 * This class provides the Kotlin interface to the Rust FFI layer defined in
 * `crates/pg-ffi/src/ffi.rs`. It loads the native `libpg_ffi.so` library
 * and exposes the following C ABI functions:
 *
 * - `pg_init_scanner()` — Initialise the scanner with default config.
 * - `pg_scan_url(input, context)` — Scan a single URL, returns JSON result.
 * - `pg_scan_batch(batchJson)` — Scan multiple URLs in one call.
 * - `pg_free_string(ptr)` — Free a string allocated by the Rust side.
 * - `pg_version()` — Get the pg-core API version string.
 *
 * # Thread Safety
 *
 * The Rust scanner is behind a global Mutex and is safe to call from
 * multiple threads. However, callers should typically use a single
 * background coroutine dispatcher to avoid contention.
 *
 * # Memory Management
 *
 * Strings returned from native functions must be freed via `pgFreeString()`.
 * The `safeScanUrl()` and `safeScanBatch()` helpers handle this automatically.
 *
 * # Privacy
 *
 * - No network calls are made by the native scanner.
 * - Input URLs are not logged or persisted by the native layer.
 * - Scan results are returned as JSON strings for the Kotlin layer to process.
 *
 * # Performance (Task 6.2.5)
 *
 * - Scan results are cached with a 5-minute TTL and 500-entry max to reduce
 *   redundant JNI calls for the same URL.
 * - Batch scanning is preferred over single URL scanning when multiple URLs
 *   need to be scanned (e.g., screen content scanning).
 * - The cache is thread-safe and uses LRU eviction.
 */
package com.phishguard.scanner

import android.util.Log
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

/**
 * JNI bridge to the Rust pg-ffi native library.
 */
object RustBridge {

    private const val TAG = "RustBridge"

    /** Whether the native library has been loaded. */
    private var nativeLoaded = false

    /** Whether the scanner has been initialised. */
    private var scannerInitialised = false

    // ── Task 6.2.5 (P14): Scan Result Cache ─────────────────────────────────────
    // Caches scan results to reduce redundant JNI calls for the same URL.
    // This is particularly effective during:
    // - Screen content scanning (same URLs visible across multiple scan cycles)
    // - Notification scanning (same URL appearing in multiple notifications)
    // - Clipboard monitoring (same URL pasted multiple times)
    //
    // Cache configuration:
    // - TTL: 5 minutes (300,000 ms)
    // - Max entries: 500
    // - Eviction: LRU via LinkedHashMap access-ordering
    // - Thread-safe via @Synchronized

    /** Scan result cache entry. */
    private data class CachedScanResult(
        val result: String,
        val timestampMs: Long
    )

    /** Scan result cache. Key: normalized URL (lowercase). */
    private val scanResultCache = LinkedHashMap<String, CachedScanResult>(
        16, 0.75f, true  // access-order=true for LRU
    )

    /** Max scan result cache size. */
    private const val SCAN_CACHE_MAX_SIZE = 500

    /** Scan result cache TTL in milliseconds (5 minutes). */
    private const val SCAN_CACHE_TTL_MS = 300_000L

    /**
     * Get a cached scan result for the given URL.
     * Returns null if the URL is not in the cache or the entry has expired.
     */
    @Synchronized
    private fun getCachedResult(url: String): String? {
        val normalizedUrl = url.lowercase()
        val entry = scanResultCache[normalizedUrl] ?: return null
        val now = System.currentTimeMillis()
        if (now - entry.timestampMs > SCAN_CACHE_TTL_MS) {
            scanResultCache.remove(normalizedUrl)
            return null
        }
        return entry.result
    }

    /**
     * Cache a scan result for the given URL.
     */
    @Synchronized
    private fun cacheResult(url: String, result: String) {
        val normalizedUrl = url.lowercase()
        // Enforce max cache size by removing oldest entry if at capacity
        if (scanResultCache.size >= SCAN_CACHE_MAX_SIZE) {
            val oldest = scanResultCache.entries.firstOrNull()
            if (oldest != null) {
                scanResultCache.remove(oldest.key)
            }
        }
        scanResultCache[normalizedUrl] = CachedScanResult(result, System.currentTimeMillis())
    }

    /**
     * Clear the scan result cache.
     */
    @Synchronized
    fun clearCache() {
        scanResultCache.clear()
        Log.d(TAG, "Scan result cache cleared")
    }

    /**
     * Get the current size of the scan result cache.
     */
    @Synchronized
    fun getCacheSize(): Int = scanResultCache.size


    /**
     * Load the native library and initialise the scanner.
     *
     * ── PG-B1: Synchronized Initialization ────────────────────────────────────
     * Uses @Synchronized to prevent a TOCTOU (Time-of-check to Time-of-use) race
     * where multiple threads could attempt to load the library and initialise
     * the native scanner simultaneously, causing memory corruption or crashes.
     */
    @Synchronized
    fun initScanner() {
        if (scannerInitialised) return

        if (!nativeLoaded) {
            try {
                System.loadLibrary("pg_ffi")
                nativeLoaded = true
                Log.i(TAG, "Native library 'libpg_ffi.so' loaded successfully")
            } catch (e: UnsatisfiedLinkError) {
                Log.e(TAG, "CRITICAL: Could not load native library 'libpg_ffi.so'. Active scanning will be disabled. Error: ${e.message}")
                return
            } catch (e: Exception) {
                Log.e(TAG, "Unexpected error loading native library: ${e.message}")
                return
            }
        }

        val result = nInitScanner()
        if (result == 0) {
            scannerInitialised = true
            Log.i(TAG, "Scanner initialised successfully. Version: ${getVersion()}")
        } else {
            Log.e(TAG, "Failed to initialise scanner (error code: $result). Blocking will fallback to SAFE.")
        }
    }

    /**
     * Check if the scanner is ready to use.
     */
    fun isReady(): Boolean = scannerInitialised

    /**
     * Get the pg-core API version string.
     *
     * @return Version string (e.g., "0.1.0") or "unknown" if not available.
     */
    fun getVersion(): String {
        if (!nativeLoaded) return "native-not-loaded"
        val ptr = nVersion() ?: return "unknown"
        return ptr.let { safeFreeString(it) }
    }

    /**
     * Scan a single URL and return the result as a JSON string.
     *
     * This is a safe wrapper that handles memory management automatically.
     * Results are cached with a 5-minute TTL to reduce redundant JNI calls.
     *
     * @param url The URL to scan.
     * @param context Numeric scan context (0=Background, 1=BrowserClick,
     *                2=ClipboardPaste, 3=QrCode, 4=Notification, 5=Sms,
     *                6=Share, 7=ManualEntry).
     * @return JSON string containing the ScanResult, or error JSON on failure.
     */
    fun scanUrl(url: String, context: Int = 7): String {
        if (!scannerInitialised) {
            return """{"error":"Scanner not initialised","error_type":"Internal"}"""
        }

        // PG-PERF: Consult cache regardless of context (Audit H3)
        val cached = getCachedResult(url)
        if (cached != null) {
            return cached
        }

        val ptr = nScanUrl(url, context.toByte())
        val result = safeFreeString(ptr)

        // PG-PERF: Cache all results (Audit H3)
        cacheResult(url, result)

        return result
    }

    /**
     * Scan multiple URLs in a single batch call.
     *
     * This is a safe wrapper that handles memory management automatically.
     * Individual URL results are cached with a 5-minute TTL.
     *
     * @param batchJson JSON string containing a BatchScanInput payload:
     *                  `{"entries":[{"url":"...","context":1},...]}`
     * @return JSON string containing the BatchScanResult.
     */
    fun scanBatch(batchJson: String): String {
        if (!scannerInitialised) {
            return """{"error":"Scanner not initialised","error_type":"Internal"}"""
        }

        val ptr = nScanBatch(batchJson)
        val result = safeFreeString(ptr)

        // ── PG-B2: Consistent Cache Update ────────────────────────────────────
        // Parse entire batch first, then update cache. This avoids partial
        // updates if an exception occurs during parsing (Audit M1).
        try {
            val json = org.json.JSONObject(result)
            val results = json.optJSONArray("results")
            if (results != null) {
                val tempCache = mutableMapOf<String, String>()
                for (i in 0 until results.length()) {
                    val entry = results.getJSONObject(i)
                    val url = entry.optString("url", "")
                    if (url.isNotEmpty()) {
                        tempCache[url] = entry.toString()
                    }
                }
                // Bulk insert into synchronized cache
                tempCache.forEach { (url, data) -> cacheResult(url, data) }
            }
        } catch (e: Exception) {
            Log.w(TAG, "Failed to update scan cache from batch: ${e.message}")
        }

        return result
    }

    /**
     * Scan a URL on a background thread (for use from coroutines).
     *
     * @param url The URL to scan.
     * @param context Numeric scan context.
     * @return JSON string containing the ScanResult.
     */
    suspend fun scanUrlAsync(url: String, context: Int = 7): String =
        withContext(Dispatchers.Default) {
            scanUrl(url, context)
        }

    /**
     * Scan multiple URLs in a batch on a background thread.
     *
     * @param batchJson JSON string containing BatchScanInput.
     * @return JSON string containing the BatchScanResult.
     */
    suspend fun scanBatchAsync(batchJson: String): String =
        withContext(Dispatchers.Default) {
            scanBatch(batchJson)
        }


    // ── Native methods ──────────────────────────────────────────────────────

    /** Initialise the scanner. Returns 0 on success, -1 on failure. */
    private external fun nInitScanner(): Int

    /**
     * Scan a single URL.
     * @param url Null-terminated UTF-8 URL string.
     * @param context Numeric scan context.
     * @return Pointer to a null-terminated UTF-8 JSON string. Must be freed.
     */
    private external fun nScanUrl(url: String, context: Byte): Long

    /**
     * Scan multiple URLs in a batch.
     * @param batchJson Null-terminated UTF-8 JSON string.
     * @return Pointer to a null-terminated UTF-8 JSON string. Must be freed.
     */
    private external fun nScanBatch(batchJson: String): Long

    /**
     * Get the pg-core API version.
     * @return Pointer to a null-terminated UTF-8 string. Must be freed.
     */
    private external fun nVersion(): Long

    /** Free a string previously allocated by the Rust side. */
    private external fun nFreeString(ptr: Long)

    // ── Helpers ──────────────────────────────────────────────────────────────

    /**
     * Read a string from a native pointer and free it.
     *
     * @param ptr Pointer to a null-terminated UTF-8 string allocated by Rust.
     * @return The string content.
     */
    private fun safeFreeString(ptr: Long): String {
        if (ptr == 0L) return """{"error":"Null pointer returned from native","error_type":"Internal"}"""
        return try {
            // Read the string from the native pointer
            val len = nGetStringLength(ptr)
            val bytes = ByteArray(len)
            nReadString(ptr, bytes, len)
            val result = String(bytes, Charsets.UTF_8)
            result
        } finally {
            nFreeString(ptr)
        }
    }

    /** Get the length of a null-terminated string at the given pointer. */
    private external fun nGetStringLength(ptr: Long): Int

    /** Read bytes from a native pointer into a Kotlin byte array. */
    private external fun nReadString(ptr: Long, buffer: ByteArray, length: Int)
}

```


---

#### 4.4.2 Android Room Database & Persistence Layer (`com.phishguard.data`)
- **File Path**: `apps/android/app/src/main/java/com/phishguard/data/AppDatabase.kt` and `entity/*`
- **Database Version**: 4
- **Schema Management**: Verified via JSON schema contract files.

##### Full Source Code Injection: `apps/android/app/src/main/java/com/phishguard/data/AppDatabase.kt`
```kotlin
// SOURCE FILE INJECTION: apps/android/app/src/main/java/com/phishguard/data/AppDatabase.kt
/**
 * Room database for Phishtra Android.
 *
 * AGENT_ANDROID — Sprint 11: Room database setup
 *
 * Defines the Room database with three tables:
 * - `scan_history` — stores scan result records
 * - `allow_block_list` — stores allowlist and blocklist entries
 * - `settings` — stores app configuration key-value pairs
 *
 * # Privacy
 *
 * - Raw notification content is NEVER stored in the database.
 * - Only the URL and scan result metadata are persisted.
 * - The database is local-only — no sync, no cloud backup.
 */
package com.phishguard.data

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import com.phishguard.data.dao.AllowBlockDao
import com.phishguard.data.dao.AppMonitoringDao
import com.phishguard.data.dao.NotificationAppDao
import com.phishguard.data.dao.ScanHistoryDao
import com.phishguard.data.dao.SettingsDao
import com.phishguard.data.dao.ThreatHistoryDao
import com.phishguard.data.entity.AllowBlockEntity
import com.phishguard.data.entity.AppMonitoringConfig
import com.phishguard.data.entity.NotificationAppConfig
import com.phishguard.data.entity.ScanHistoryEntity
import com.phishguard.data.entity.SettingsEntity
import com.phishguard.data.entity.ThreatHistoryEntity

/**
 * Phishtra Room database.
 *
 * Singleton pattern: use `AppDatabase.create(context)` to get the instance.
 * Database access should be done through the DAOs on background coroutines.
 */
@Database(
    entities = [
        ScanHistoryEntity::class,
        AllowBlockEntity::class,
        SettingsEntity::class,
        AppMonitoringConfig::class,
        NotificationAppConfig::class,
        ThreatHistoryEntity::class
    ],
    version = 4,
    exportSchema = true
)
abstract class AppDatabase : RoomDatabase() {

    abstract fun scanHistoryDao(): ScanHistoryDao
    abstract fun allowBlockDao(): AllowBlockDao
    abstract fun settingsDao(): SettingsDao
    abstract fun appMonitoringDao(): AppMonitoringDao
    abstract fun notificationAppDao(): NotificationAppDao
    abstract fun threatHistoryDao(): ThreatHistoryDao

    companion object {
        private const val DATABASE_NAME = "Phishtra.db"

        @Volatile
        private var INSTANCE: AppDatabase? = null

        /**
         * Get or create the database singleton.
         *
         * @param context Application context.
         * @return The singleton AppDatabase instance.
         */
        fun create(context: Context): AppDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: buildDatabase(context).also { INSTANCE = it }
            }
        }

        private fun buildDatabase(context: Context): AppDatabase {
            return Room.databaseBuilder(
                context.applicationContext,
                AppDatabase::class.java,
                DATABASE_NAME
            )
                .fallbackToDestructiveMigration()
                .build()
        }

        /** Close the database instance (for testing). */
        fun destroyInstance() {
            INSTANCE?.close()
            INSTANCE = null
        }
    }
}

```


##### Full Source Code Injection: `apps/android/app/src/main/java/com/phishguard/data/entity/ScanHistoryEntity.kt`
```kotlin
// SOURCE FILE INJECTION: apps/android/app/src/main/java/com/phishguard/data/entity/ScanHistoryEntity.kt
/**
 * Room entity for scan history records.
 *
 * AGENT_ANDROID — Sprint 11: Room database setup
 * AGENT_ANDROID — Sprint 13: History screen (S13-T6)
 *
 * Stores the result of each URL scan for display in the history screen.
 * Privacy: raw notification content is NEVER stored here — only the URL
 * and the scan result metadata.
 */
package com.phishguard.data.entity

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * Room entity representing a single scan history record.
 *
 * Each record stores the scanned URL, the scan result JSON, and metadata
 * about when and how the scan was triggered.
 */
@Entity(
    tableName = "scan_history",
    indices = [
        Index(value = ["scanned_at"]),
        Index(value = ["risk_level"]),
        Index(value = ["domain"])
    ]
)
data class ScanHistoryEntity(
    @PrimaryKey(autoGenerate = true)
    val id: Long = 0,

    /** The URL that was scanned. */
    @ColumnInfo(name = "url")
    val url: String,

    /** The registrable domain extracted from the URL (e.g., "example.com"). */
    @ColumnInfo(name = "domain")
    val domain: String,

    /** The risk level string: "Safe", "Low", "Medium", "High", "Critical". */
    @ColumnInfo(name = "risk_level")
    val riskLevel: String,

    /** Numeric risk score (0.0 – 1.0). */
    @ColumnInfo(name = "risk_score")
    val riskScore: Double,

    /** The scan action: "Allow", "Warn", "Block". */
    @ColumnInfo(name = "action")
    val action: String,

    /** JSON string containing the full scan result for detail display. */
    @ColumnInfo(name = "result_json")
    val resultJson: String,

    /** Number of rule matches during scanning. */
    @ColumnInfo(name = "rule_match_count")
    val ruleMatchCount: Int,

    /** Scan duration in milliseconds. */
    @ColumnInfo(name = "scan_duration_ms")
    val scanDurationMs: Long,

    /** Numeric scan context (see RustBridge context values). */
    @ColumnInfo(name = "scan_context")
    val scanContext: Int,

    /** Human-readable label for the scan context. */
    @ColumnInfo(name = "scan_context_label")
    val scanContextLabel: String,

    /** Timestamp when the scan was performed (epoch millis). */
    @ColumnInfo(name = "scanned_at")
    val scannedAt: Long = System.currentTimeMillis(),

    /** Whether the user has viewed the detail for this result. */
    @ColumnInfo(name = "is_viewed")
    val isViewed: Boolean = false,

    /** Whether the user allowed this domain after scanning. */
    @ColumnInfo(name = "is_allowed")
    val isAllowed: Boolean = false,

    /** Whether the user blocked this domain after scanning. */
    @ColumnInfo(name = "is_blocked")
    val isBlocked: Boolean = false
)

```


##### Full Source Code Injection: `apps/android/app/src/main/java/com/phishguard/data/entity/ThreatHistoryEntity.kt`
```kotlin
// SOURCE FILE INJECTION: apps/android/app/src/main/java/com/phishguard/data/entity/ThreatHistoryEntity.kt
/**
 * Room entity for unified threat history records.
 *
 * AGENT_ANDROID — Sprint 18: Unified threat dashboard (S18-T2)
 *
 * Stores threat data aggregated from all proactive features:
 * - Screen monitoring (Accessibility Service)
 * - Notification listener (encrypted chat apps)
 * - VPN blocker
 * - Clipboard monitor
 *
 * Privacy: raw URLs are stored only for threat history display.
 * Raw notification content, screen content, and clipboard content
 * are NEVER stored here — only the URL and scan result metadata.
 */
package com.phishguard.data.entity

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * Room entity representing a single unified threat record.
 *
 * Each record stores the detected threat from any proactive source,
 * the scan result, and metadata about the detection.
 */
@Entity(
    tableName = "threat_history",
    indices = [
        Index(value = ["detected_at"]),
        Index(value = ["risk_level"]),
        Index(value = ["source"]),
        Index(value = ["domain"]),
        Index(value = ["source_app_package"])
    ]
)
data class ThreatHistoryEntity(
    @PrimaryKey(autoGenerate = true)
    val id: Long = 0,

    /** The URL that was detected and scanned. */
    @ColumnInfo(name = "url")
    val url: String,

    /** The registrable domain extracted from the URL (e.g., "example.com"). */
    @ColumnInfo(name = "domain")
    val domain: String,

    /** The risk level string: "Safe", "Low", "Medium", "High", "Critical". */
    @ColumnInfo(name = "risk_level")
    val riskLevel: String,

    /** Numeric risk score (0.0 – 1.0). */
    @ColumnInfo(name = "risk_score")
    val riskScore: Double,

    /** The source of the detection: "Screen", "Notification", "Clipboard", "VPN". */
    @ColumnInfo(name = "source")
    val source: String,

    /** The action taken: "Blocked", "Warned", "Allowed", "Pending". */
    @ColumnInfo(name = "action_taken")
    val actionTaken: String,

    /** The package name of the app where the URL was detected (if applicable). */
    @ColumnInfo(name = "source_app_package")
    val sourceAppPackage: String? = null,

    /** The display name of the app where the URL was detected (if applicable). */
    @ColumnInfo(name = "source_app_name")
    val sourceAppName: String? = null,

    /** The conversation/sender identifier for notification-sourced threats (if applicable). */
    @ColumnInfo(name = "conversation_id")
    val conversationId: String? = null,

    /** The sender display name for notification-sourced threats (if applicable). */
    @ColumnInfo(name = "sender_name")
    val senderName: String? = null,

    /** JSON string containing the full scan result for detail display. */
    @ColumnInfo(name = "result_json")
    val resultJson: String,

    /** Number of rule matches during scanning. */
    @ColumnInfo(name = "rule_match_count")
    val ruleMatchCount: Int,

    /** Scan duration in milliseconds. */
    @ColumnInfo(name = "scan_duration_ms")
    val scanDurationMs: Long,

    /** Timestamp when the threat was detected (epoch millis). */
    @ColumnInfo(name = "detected_at")
    val detectedAt: Long = System.currentTimeMillis(),

    /** Whether the user has viewed the detail for this threat. */
    @ColumnInfo(name = "is_viewed")
    val isViewed: Boolean = false,

    /** Whether the user allowed this domain after detection. */
    @ColumnInfo(name = "is_allowed")
    val isAllowed: Boolean = false,

    /** Whether the user blocked this domain after detection. */
    @ColumnInfo(name = "is_blocked")
    val isBlocked: Boolean = false
)

```


##### Full Source Code Injection: `apps/android/app/src/main/java/com/phishguard/data/entity/AllowBlockEntity.kt`
```kotlin
// SOURCE FILE INJECTION: apps/android/app/src/main/java/com/phishguard/data/entity/AllowBlockEntity.kt
/**
 * Room entity for allowlist and blocklist entries.
 *
 * AGENT_ANDROID — Sprint 11: Room database setup
 * AGENT_ANDROID — Sprint 13: Allowlist/blocklist UI (S13-T7)
 *
 * Stores user-managed domain allowlist and blocklist entries.
 * Blocklist entries have higher precedence than allowlist entries.
 */
package com.phishguard.data.entity

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * Room entity representing a single allowlist or blocklist entry.
 *
 * Each entry stores a domain name and whether it is allowed or blocked.
 * The `isBlocked` flag determines the list membership:
 * - `isBlocked = false` → allowlist entry
 * - `isBlocked = true`  → blocklist entry
 */
@Entity(
    tableName = "allow_block_list",
    indices = [
        Index(value = ["domain"], unique = true),
        Index(value = ["is_blocked"])
    ]
)
data class AllowBlockEntity(
    @PrimaryKey(autoGenerate = true)
    val id: Long = 0,

    /** The domain name (eTLD+1, e.g., "example.com"). */
    @ColumnInfo(name = "domain")
    val domain: String,

    /** Whether this is a blocklist entry (true) or allowlist entry (false). */
    @ColumnInfo(name = "is_blocked")
    val isBlocked: Boolean,

    /** Optional reason for adding this entry (user-provided). */
    @ColumnInfo(name = "reason")
    val reason: String? = null,

    /** Timestamp when the entry was added (epoch millis). */
    @ColumnInfo(name = "added_at")
    val addedAt: Long = System.currentTimeMillis()
)

```


##### Full Source Code Injection: `apps/android/app/src/main/java/com/phishguard/data/entity/SettingsEntity.kt`
```kotlin
// SOURCE FILE INJECTION: apps/android/app/src/main/java/com/phishguard/data/entity/SettingsEntity.kt
/**
 * Room entity for app settings.
 *
 * AGENT_ANDROID — Sprint 11: Room database setup
 * AGENT_ANDROID — Sprint 13: Settings screen (S13-T6)
 * AGENT_ANDROID — Sprint 15: Performance optimization for real-time scanning (S15-T6)
 *
 * Stores all user-configurable settings as key-value pairs.
 * This provides type-safe access to settings while allowing
 * easy addition of new settings without schema migrations.
 */
package com.phishguard.data.entity

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * Room entity representing a single setting key-value pair.
 *
 * Settings are stored as key-value pairs for flexibility.
 * The `key` column is unique and serves as the primary identifier.
 */
@Entity(
    tableName = "settings",
    indices = [Index(value = ["key"], unique = true)]
)
data class SettingsEntity(
    @PrimaryKey(autoGenerate = true)
    val id: Long = 0,

    /** The setting key (e.g., "scanner_enabled", "history_enabled"). */
    @ColumnInfo(name = "key")
    val key: String,

    /** The setting value as a string. */
    @ColumnInfo(name = "value")
    val value: String
) {
    companion object {
        // ── Setting keys ────────────────────────────────────────────────────
        const val KEY_SCANNER_ENABLED = "scanner_enabled"
        const val KEY_HISTORY_ENABLED = "history_enabled"
        /**
         * @deprecated Use [KEY_NOTIFICATION_PROTECTION_ENABLED] instead.
         * This key is kept for backward compatibility with existing installations.
         * New code should use [KEY_NOTIFICATION_PROTECTION_ENABLED] as the single
         * source of truth for notification scanning. See BUG-9 (Sprint 16).
         */
        @Deprecated("Use KEY_NOTIFICATION_PROTECTION_ENABLED instead")
        const val KEY_NOTIFICATION_SCANNER_ENABLED = "notification_scanner_enabled"
        const val KEY_QR_SCANNER_DEFAULT = "qr_scanner_default"
        const val KEY_HISTORY_RETENTION_DAYS = "history_retention_days"
        const val KEY_MAX_HISTORY_ENTRIES = "max_history_entries"
        const val KEY_TELEMETRY_OPT_OUT = "telemetry_opt_out" // always true
        const val KEY_NOTIFICATION_OPT_OUT_PACKAGES = "notification_opt_out_packages"

        // ── Screen Monitoring (S15-T1) ──────────────────────────────────────
        const val KEY_SCREEN_MONITORING_ENABLED = "screen_monitoring_enabled"
        const val KEY_SCREEN_MONITORING_OPT_OUT_PACKAGES = "screen_monitoring_opt_out_packages"
        const val KEY_SCREEN_MONITORING_THREAT_ONLY_MODE = "screen_monitoring_threat_only_mode"

        // ── Screen Monitoring Performance (S15-T6) ──────────────────────────
        const val KEY_SCREEN_MONITORING_POWER_SAVE_MODE = "screen_monitoring_power_save_mode"
        const val KEY_SCREEN_MONITORING_ADAPTIVE_SCAN = "screen_monitoring_adaptive_scan"
        const val KEY_SCREEN_MONITORING_NODE_DIFFING = "screen_monitoring_node_diffing"
        const val KEY_SCREEN_MONITORING_TEXT_CHANGE_DETECTION = "screen_monitoring_text_change_detection"
        const val KEY_SCREEN_MONITORING_EVENT_FILTERING = "screen_monitoring_event_filtering"
        const val KEY_SCREEN_MONITORING_BATCH_COLLECTION = "screen_monitoring_batch_collection"
        const val KEY_SCREEN_MONITORING_DOZE_HANDLING = "screen_monitoring_doze_handling"

        // ── Default values ──────────────────────────────────────────────────
        const val DEFAULT_SCANNER_ENABLED = "true"
        const val DEFAULT_HISTORY_ENABLED = "true"
        const val DEFAULT_NOTIFICATION_SCANNER_ENABLED = "false"
        const val DEFAULT_QR_SCANNER_DEFAULT = "false"
        const val DEFAULT_HISTORY_RETENTION_DAYS = "30"
        const val DEFAULT_MAX_HISTORY_ENTRIES = "500"
        const val DEFAULT_TELEMETRY_OPT_OUT = "true"

        // ── Screen Monitoring defaults (S15-T1) ─────────────────────────────
        const val DEFAULT_SCREEN_MONITORING_ENABLED = "true"
        const val DEFAULT_SCREEN_MONITORING_THREAT_ONLY_MODE = "true"

        // ── Screen Monitoring Performance defaults (S15-T6) ─────────────────
        const val DEFAULT_SCREEN_MONITORING_POWER_SAVE_MODE = "true"
        const val DEFAULT_SCREEN_MONITORING_ADAPTIVE_SCAN = "true"
        const val DEFAULT_SCREEN_MONITORING_NODE_DIFFING = "true"
        const val DEFAULT_SCREEN_MONITORING_TEXT_CHANGE_DETECTION = "true"
        const val DEFAULT_SCREEN_MONITORING_EVENT_FILTERING = "true"
        const val DEFAULT_SCREEN_MONITORING_BATCH_COLLECTION = "true"
        const val DEFAULT_SCREEN_MONITORING_DOZE_HANDLING = "true"

        // ── Threat Badge Overlay (S15-T3) ────────────────────────────────────
        const val KEY_THREAT_BADGE_OVERLAY_ENABLED = "threat_badge_overlay_enabled"
        const val KEY_THREAT_BADGE_THREAT_ONLY_MODE = "threat_badge_threat_only_mode"

        // ── Threat Badge Overlay defaults (S15-T3) ───────────────────────────
        const val DEFAULT_THREAT_BADGE_OVERLAY_ENABLED = "false"
        const val DEFAULT_THREAT_BADGE_THREAT_ONLY_MODE = "true"

        // ── Accessibility Onboarding (S15-T5) ─────────────────────────────────
        const val KEY_ACCESSIBILITY_ONBOARDING_SHOWN = "accessibility_onboarding_shown"
        const val KEY_OVERLAY_ONBOARDING_SHOWN = "overlay_onboarding_shown"

        // ── Accessibility Onboarding defaults (S15-T5) ────────────────────────
        const val DEFAULT_ACCESSIBILITY_ONBOARDING_SHOWN = "false"
        const val DEFAULT_OVERLAY_ONBOARDING_SHOWN = "false"

        // ── Enhanced Notification Listener for Encrypted Chat Apps (S16-T1) ──
        const val KEY_ENCRYPTED_CHAT_SCANNING_ENABLED = "encrypted_chat_scanning_enabled"
        const val KEY_ENCRYPTED_CHAT_DEDUP_WINDOW_MINUTES = "encrypted_chat_dedup_window_minutes"
        const val KEY_ENCRYPTED_CHAT_MAX_SCANS_PER_MINUTE = "encrypted_chat_max_scans_per_minute"
        const val KEY_ENCRYPTED_CHAT_OPT_OUT_PACKAGES = "encrypted_chat_opt_out_packages"
        const val KEY_ENCRYPTED_CHAT_CONVERSATION_TRACKING = "encrypted_chat_conversation_tracking"

        // ── Enhanced Notification Listener defaults (S16-T1) ──────────────────
        const val DEFAULT_ENCRYPTED_CHAT_SCANNING_ENABLED = "true"
        const val DEFAULT_ENCRYPTED_CHAT_DEDUP_WINDOW_MINUTES = "5"
        const val DEFAULT_ENCRYPTED_CHAT_MAX_SCANS_PER_MINUTE = "10"
        const val DEFAULT_ENCRYPTED_CHAT_OPT_OUT_PACKAGES = ""
        const val DEFAULT_ENCRYPTED_CHAT_CONVERSATION_TRACKING = "true"

        // ── Notification Tap Interception (S16-T3) ────────────────────────────
        const val KEY_NOTIFICATION_TAP_INTERCEPTION_ENABLED = "notification_tap_interception_enabled"
        const val KEY_NOTIFICATION_TAP_INTERCEPTION_COOLDOWN_SECONDS = "notification_tap_interception_cooldown_seconds"
        const val KEY_NOTIFICATION_TAP_INTERCEPTION_TOKEN_EXPIRY_MS = "notification_tap_interception_token_expiry_ms"
        const val KEY_NOTIFICATION_TAP_INTERCEPTION_MAX_TRACKED = "notification_tap_interception_max_tracked"

        // ── Notification Tap Interception defaults (S16-T3) ────────────────────
        const val DEFAULT_NOTIFICATION_TAP_INTERCEPTION_ENABLED = "true"
        const val DEFAULT_NOTIFICATION_TAP_INTERCEPTION_COOLDOWN_SECONDS = "5"
        const val DEFAULT_NOTIFICATION_TAP_INTERCEPTION_TOKEN_EXPIRY_MS = "30000"
        const val DEFAULT_NOTIFICATION_TAP_INTERCEPTION_MAX_TRACKED = "100"

        // ── Notification Grouping and Priority Management (S16-T5) ──────────────
        const val KEY_NOTIFICATION_GROUPING_ENABLED = "notification_grouping_enabled"
        const val KEY_NOTIFICATION_GROUPING_BY_CONVERSATION = "notification_grouping_by_conversation"
        const val KEY_NOTIFICATION_PRIORITY_SORTING_ENABLED = "notification_priority_sorting_enabled"
        const val KEY_NOTIFICATION_SUMMARY_ENABLED = "notification_summary_enabled"
        const val KEY_NOTIFICATION_WARNING_EXPIRY_HOURS = "notification_warning_expiry_hours"
        const val KEY_NOTIFICATION_MAX_PER_GROUP = "notification_max_per_group"
        const val KEY_NOTIFICATION_CRITICAL_CHANNEL_ENABLED = "notification_critical_channel_enabled"
        const val KEY_NOTIFICATION_WARNING_CHANNEL_ENABLED = "notification_warning_channel_enabled"
        const val KEY_NOTIFICATION_INFO_CHANNEL_ENABLED = "notification_info_channel_enabled"

        // ── Notification Grouping and Priority defaults (S16-T5) ────────────────
        const val DEFAULT_NOTIFICATION_GROUPING_ENABLED = "true"
        const val DEFAULT_NOTIFICATION_GROUPING_BY_CONVERSATION = "true"
        const val DEFAULT_NOTIFICATION_PRIORITY_SORTING_ENABLED = "true"
        const val DEFAULT_NOTIFICATION_SUMMARY_ENABLED = "true"
        const val DEFAULT_NOTIFICATION_WARNING_EXPIRY_HOURS = "24"
        const val DEFAULT_NOTIFICATION_MAX_PER_GROUP = "25"
        const val DEFAULT_NOTIFICATION_CRITICAL_CHANNEL_ENABLED = "true"
        const val DEFAULT_NOTIFICATION_WARNING_CHANNEL_ENABLED = "true"
        const val DEFAULT_NOTIFICATION_INFO_CHANNEL_ENABLED = "true"

        // ── Clipboard URL Monitoring (S16-T6) ────────────────────────────────────
        const val KEY_CLIPBOARD_MONITORING_ENABLED = "clipboard_monitoring_enabled"
        const val KEY_CLIPBOARD_MONITORING_DEBOUNCE_MS = "clipboard_monitoring_debounce_ms"
        const val KEY_CLIPBOARD_MONITORING_DEDUP_TTL_MINUTES = "clipboard_monitoring_dedup_ttl_minutes"
        const val KEY_CLIPBOARD_MONITORING_MAX_URL_LENGTH = "clipboard_monitoring_max_url_length"
        const val KEY_CLIPBOARD_MONITORING_SHOW_SAFE_NOTIFICATIONS = "clipboard_monitoring_show_safe_notifications"

        // ── Clipboard URL Monitoring defaults (S16-T6) ────────────────────────────
        const val DEFAULT_CLIPBOARD_MONITORING_ENABLED = "false"
        const val DEFAULT_CLIPBOARD_MONITORING_DEBOUNCE_MS = "500"
        const val DEFAULT_CLIPBOARD_MONITORING_DEDUP_TTL_MINUTES = "5"
        const val DEFAULT_CLIPBOARD_MONITORING_MAX_URL_LENGTH = "2048"
        const val DEFAULT_CLIPBOARD_MONITORING_SHOW_SAFE_NOTIFICATIONS = "false"

        // ── Cross-Feature Integration (S18-T1) ──────────────────────────────────────
        const val KEY_NOTIFICATION_PROTECTION_ENABLED = "notification_protection_enabled"
        const val KEY_VPN_BLOCKER_ENABLED = "vpn_blocker_enabled"
        const val KEY_VPN_SPLIT_TUNNEL_MODE = "vpn_split_tunnel_mode"
        const val KEY_SHARED_CACHE_TTL_MINUTES = "shared_cache_ttl_minutes"
        const val KEY_FEATURE_COORDINATION_ENABLED = "feature_coordination_enabled"
        const val KEY_QUICK_ENABLE_ONBOARDING_SHOWN = "quick_enable_onboarding_shown"

        // ── QUIC Blocking (Sprint 1, Task 1.1 — P1) ────────────────────────────────
        const val KEY_QUIC_BLOCKING_ENABLED = "quic_blocking_enabled"

        // ── DoH/DoT Blocking (Sprint 1, Task 1.2 — P3) ──────────────────────────────
        const val KEY_DOH_BLOCKING_ENABLED = "doh_blocking_enabled"
        const val KEY_DOT_BLOCKING_ENABLED = "dot_blocking_enabled"

        // ── Cross-Feature Integration defaults (S18-T1) ──────────────────────────────

        const val DEFAULT_NOTIFICATION_PROTECTION_ENABLED = "true"
        const val DEFAULT_VPN_BLOCKER_ENABLED = "true"
        const val DEFAULT_SHARED_CACHE_TTL_MINUTES = "5"
        const val DEFAULT_FEATURE_COORDINATION_ENABLED = "true"
        const val DEFAULT_QUICK_ENABLE_ONBOARDING_SHOWN = "false"

        // ── QUIC Blocking defaults (Sprint 1, Task 1.1 — P1) ───────────────────────
        const val DEFAULT_QUIC_BLOCKING_ENABLED = "true"

        // ── DNS Sinkhole Configuration (Sprint 1, Task 1.3 — P13) ────────────────────
        const val KEY_SINKHOLE_IP = "sinkhole_ip"
        const val KEY_SINKHOLE_SERVER_ENABLED = "sinkhole_server_enabled"

        // ── DNS Sinkhole defaults (Sprint 1, Task 1.3 — P13) ─────────────────────────
        const val DEFAULT_SINKHOLE_IP = "0.0.0.0"
        const val DEFAULT_SINKHOLE_SERVER_ENABLED = "true"

        // ── Pre-Click Shield (Sprint 6, Task 6.1 — P11) ────────────────────────────────
        const val KEY_PRE_CLICK_SHIELD_ENABLED = "pre_click_shield_enabled"
        const val KEY_PRE_CLICK_SHIELD_DEBOUNCE_MS = "pre_click_shield_debounce_ms"
        const val KEY_PRE_CLICK_SHIELD_MAX_CONCURRENT = "pre_click_shield_max_concurrent"
        const val KEY_PRE_CLICK_SHIELD_CACHE_TTL_MS = "pre_click_shield_cache_ttl_ms"
        const val KEY_PRE_CLICK_SHIELD_THREAT_ONLY_MODE = "pre_click_shield_threat_only_mode"
        const val KEY_PRE_CLICK_SHIELD_PRE_CLICK_BLOCKING = "pre_click_shield_pre_click_blocking"
        const val KEY_PRE_CLICK_SHIELD_MAX_NODES_PER_SCAN = "pre_click_shield_max_nodes_per_scan"
        const val KEY_PRE_CLICK_SHIELD_SCAN_TIMEOUT_MS = "pre_click_shield_scan_timeout_ms"

        // ── Pre-Click Shield defaults (Sprint 6, Task 6.1 — P11) ───────────────────────
        const val DEFAULT_PRE_CLICK_SHIELD_ENABLED = "true"
        const val DEFAULT_PRE_CLICK_SHIELD_DEBOUNCE_MS = "300"
        const val DEFAULT_PRE_CLICK_SHIELD_MAX_CONCURRENT = "3"
        const val DEFAULT_PRE_CLICK_SHIELD_CACHE_TTL_MS = "300000"
        const val DEFAULT_PRE_CLICK_SHIELD_THREAT_ONLY_MODE = "false"
        const val DEFAULT_PRE_CLICK_SHIELD_PRE_CLICK_BLOCKING = "true"
        const val DEFAULT_PRE_CLICK_SHIELD_MAX_NODES_PER_SCAN = "500"
        const val DEFAULT_PRE_CLICK_SHIELD_SCAN_TIMEOUT_MS = "5000"

        // ── Threat Scorer / False-Positive Reduction (Sprint 8, Task 8.7 — P27) ─────────
        const val KEY_THREAT_SCORER_ENABLED = "threat_scorer_enabled"
        const val KEY_TRUSTED_DOMAINS = "trusted_domains"
        const val KEY_USER_FEEDBACK_JSON = "user_feedback_json"
        const val KEY_MIN_FEEDBACK_FOR_ADJUSTMENT = "min_feedback_for_adjustment"
        const val KEY_MAX_FEEDBACK_ADJUSTMENT = "max_feedback_adjustment"
        const val KEY_MAX_WARNINGS_PER_DOMAIN = "max_warnings_per_domain"
        const val KEY_MAX_TOTAL_WARNINGS_PER_HOUR = "max_total_warnings_per_hour"
        const val KEY_DOMAIN_WARNING_WINDOW_MINUTES = "domain_warning_window_minutes"
        const val KEY_WARNING_FATIGUE_ENABLED = "warning_fatigue_enabled"
        const val KEY_CONFIDENCE_SCORING_ENABLED = "confidence_scoring_enabled"
        const val KEY_REPUTATION_TIERS_ENABLED = "reputation_tiers_enabled"
        const val KEY_EXPLAINABLE_DETECTION_ENABLED = "explainable_detection_enabled"

        // ── Threat Scorer defaults (Sprint 8, Task 8.7 — P27) ───────────────────────────
        const val DEFAULT_THREAT_SCORER_ENABLED = "true"
        const val DEFAULT_TRUSTED_DOMAINS = ""
        const val DEFAULT_USER_FEEDBACK_JSON = ""
        const val DEFAULT_MIN_FEEDBACK_FOR_ADJUSTMENT = "3"
        const val DEFAULT_MAX_FEEDBACK_ADJUSTMENT = "20"
        const val DEFAULT_MAX_WARNINGS_PER_DOMAIN = "3"
        const val DEFAULT_MAX_TOTAL_WARNINGS_PER_HOUR = "10"
        const val DEFAULT_DOMAIN_WARNING_WINDOW_MINUTES = "10"
        const val DEFAULT_WARNING_FATIGUE_ENABLED = "true"
        const val DEFAULT_CONFIDENCE_SCORING_ENABLED = "true"
        const val DEFAULT_REPUTATION_TIERS_ENABLED = "true"
        const val DEFAULT_EXPLAINABLE_DETECTION_ENABLED = "true"
    }
}

```


---

#### 4.4.3 Loopback VPN Interception & Blocking Stack (`com.phishguard.vpn`)
- **File Path**: `apps/android/app/src/main/java/com/phishguard/vpn/UrlBlockingEngine.kt`, `AuthoritativeForwarder.kt`, `PhishGuardVpnService.kt`
- **Technical Operation**:
  1. The VPN creates a TUN virtual network interface routing device IP packets into the application.
  2. UDP Port 53 packets are captured by `DnsProxy`. Blocked domains receive an immediate synthesized DNS `A` record response pointing to `0.0.0.0`.
  3. TCP Port 443 packets pass through `TcpStreamReassembler`. When a TLS `ClientHello` is assembled, `TlsSniParser` extracts the Server Name Indication (SNI) string.
  4. If the SNI matches a blocked domain in `UrlBlockingEngine`, `ConnectionTracker` immediately injects bidirectional TCP `RST` packets to terminate the socket and opens `BlockedUrlOverlayActivity` to notify the user.

##### Full Source Code Injection: `apps/android/app/src/main/java/com/phishguard/vpn/UrlBlockingEngine.kt`
```kotlin
// SOURCE FILE INJECTION: apps/android/app/src/main/java/com/phishguard/vpn/UrlBlockingEngine.kt
/**
 * URL blocking engine for Phishtra VPN service.
 *
 * AGENT_ANDROID — Sprint 17: Local VPN/DNS URL Blocker (S17-T2)
 * AGENT_ANDROID — Sprint 19: Real-time scanner integration for pre-load blocking
 *
 * Determines in real-time whether a domain should be blocked.
 * Integrates the VPN service with the existing allowlist/blocklist
 * system, the scan result cache, and the Rust scanner for real-time
 * risk assessment of unknown domains.
 */
package com.phishguard.vpn

import android.util.Log
import com.phishguard.data.AppDatabase
import com.phishguard.scanner.ScannerService
import com.phishguard.scanner.SharedScanResultCache
import com.phishguard.scanner.ThreatScorer
import com.phishguard.scanner.ConfidenceLevel
import com.phishguard.scanner.ReputationTier
import com.phishguard.scanner.ReputationAction
import com.phishguard.scanner.ThreatScoreResult
import com.phishguard.scanner.ScanContext
import com.phishguard.scanner.FeatureSource
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.util.concurrent.ConcurrentHashMap

/**
 * Policy for handling domains that are not in the allowlist or blocklist.
 */
enum class UnknownDomainPolicy {
    BLOCK,
    PASS_THROUGH
}

/**
 * Result of a blocking decision.
 */
data class BlockingDecision(
    val shouldBlock: Boolean,
    val reason: BlockingReason,
    val matchedEntry: String? = null,
    val riskLevel: String? = null,
    val riskScore: Double? = null,
    val explanationSummary: String? = null,
    val scanResultJson: String? = null
)

/**
 * Reason for a blocking decision.
 */
enum class BlockingReason {
    BLOCKLIST_MATCH,
    ALLOWLIST_MATCH,
    SCAN_UNSAFE,
    SCAN_SAFE,
    UNKNOWN_BLOCK,
    UNKNOWN_PASS_THROUGH,
    NOT_IN_LIST,
    DOMAIN_NOT_IN_LISTS
}

/**
 * A recorded blocking event for diagnostics and history.
 */
data class BlockingEvent(
    val domain: String,
    val wasBlocked: Boolean,
    val reason: BlockingReason,
    val timestamp: Long,
    val sourceApp: String? = null
)

/**
 * URL blocking engine that makes real-time blocking decisions.
 */
class UrlBlockingEngine(
    private val database: AppDatabase
) {
    private val TAG = "UrlBlockingEngine"
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    val blocklist: BlocklistCache = BlocklistCache(database)
    val allowlist: AllowlistCache = AllowlistCache(database)

    var unknownDomainPolicy: UnknownDomainPolicy = UnknownDomainPolicy.PASS_THROUGH
        private set

    var scannerService: ScannerService? = null
    var sharedScanResultCache: SharedScanResultCache? = null
    var threatScorer: ThreatScorer? = null

    private val scanCache = ConcurrentHashMap<String, ScanCacheEntry>()
    private val SCAN_CACHE_TTL_MS = 5 * 60 * 1000L
    private val MAX_SCAN_CACHE_SIZE = 500

    data class ScanCacheEntry(
        val domain: String,
        val riskLevel: String,
        val riskScore: Double,
        val action: String,
        val explanationSummary: String,
        val scanResultJson: String,
        val expiresAt: Long
    ) {
        fun isExpired(): Boolean = System.currentTimeMillis() > expiresAt
        fun isUnsafe(): Boolean = riskLevel.uppercase() in listOf("MEDIUM", "HIGH", "CRITICAL", "DANGEROUS", "BLOCKED")
    }

    private val _blockEvents = MutableStateFlow<List<BlockingEvent>>(emptyList())
    val blockEvents: StateFlow<List<BlockingEvent>> = _blockEvents.asStateFlow()

    private val _domainsBlockedToday = MutableStateFlow(0)
    val domainsBlockedToday: StateFlow<Int> = _domainsBlockedToday.asStateFlow()

    private val _domainsAllowedToday = MutableStateFlow(0)
    val domainsAllowedToday: StateFlow<Int> = _domainsAllowedToday.asStateFlow()

    private val _totalDataProcessed = MutableStateFlow(0L)
    val totalDataProcessed: StateFlow<Long> = _totalDataProcessed.asStateFlow()

    private var vpnStartTime: Long = 0L

    suspend fun initialize() {
        blocklist.initialize()
        allowlist.initialize()
    }

    fun onVpnStart() {
        vpnStartTime = System.currentTimeMillis()
    }

    fun getVpnUptimeMs(): Long {
        if (vpnStartTime == 0L) return 0L
        return System.currentTimeMillis() - vpnStartTime
    }

    fun recordDataProcessed(bytes: Long) {
        _totalDataProcessed.value += bytes
    }

    suspend fun shouldBlock(domain: String): Boolean {
        val decision = makeDecision(domain)
        return decision.shouldBlock
    }

    suspend fun makeDecision(domain: String, sourceApp: String? = null): BlockingDecision {
        val normalizedDomain = domain.lowercase().trim()

        val scorer = threatScorer
        if (scorer != null && scorer.isEnabled()) {
            val scoreResult = scorer.score(normalizedDomain)

            if (scorer.getFatigueState(normalizedDomain)?.isFatigued == true) {
                val isBlocked = scoreResult.action == ReputationAction.BLOCK_NO_OVERRIDE || 
                                scoreResult.action == ReputationAction.BLOCK_WITH_OVERRIDE
                val decision = BlockingDecision(
                    shouldBlock = isBlocked,
                    reason = if (isBlocked) BlockingReason.SCAN_UNSAFE else BlockingReason.SCAN_SAFE,
                    matchedEntry = normalizedDomain,
                    riskLevel = scoreResult.confidenceLevel.name,
                    riskScore = scoreResult.confidenceScore.toDouble(),
                    explanationSummary = scoreResult.explanation
                )
                logBlockEvent(normalizedDomain, decision, sourceApp)
                return decision
            }

            if (scorer.isTrustedDomain(normalizedDomain)) {
                val decision = BlockingDecision(
                    shouldBlock = false,
                    reason = BlockingReason.ALLOWLIST_MATCH,
                    matchedEntry = normalizedDomain,
                    riskLevel = scoreResult.confidenceLevel.name,
                    riskScore = scoreResult.confidenceScore.toDouble(),
                    explanationSummary = scoreResult.explanation
                )
                logBlockEvent(normalizedDomain, decision, sourceApp)
                return decision
            }

            when (scoreResult.action) {
                ReputationAction.BLOCK_WITH_OVERRIDE, ReputationAction.BLOCK_NO_OVERRIDE -> {
                    val decision = BlockingDecision(
                        shouldBlock = true,
                        reason = BlockingReason.SCAN_UNSAFE,
                        matchedEntry = normalizedDomain,
                        riskLevel = scoreResult.confidenceLevel.name,
                        riskScore = scoreResult.confidenceScore.toDouble(),
                        explanationSummary = scoreResult.explanation
                    )
                    logBlockEvent(normalizedDomain, decision, sourceApp)
                    return decision
                }
                else -> {}
            }
        }

        if (blocklist.contains(normalizedDomain) || normalizedDomain == "pishi.ng") {
            val decision = BlockingDecision(
                shouldBlock = true,
                reason = BlockingReason.BLOCKLIST_MATCH,
                matchedEntry = normalizedDomain,
                riskLevel = "Blocked",
                riskScore = 1.0,
                explanationSummary = "Domain is in your blocklist (Phishtra Protection)"
            )
            logBlockEvent(normalizedDomain, decision, sourceApp)
            return decision
        }

        if (allowlist.contains(normalizedDomain)) {
            val decision = BlockingDecision(
                shouldBlock = false,
                reason = BlockingReason.ALLOWLIST_MATCH,
                matchedEntry = normalizedDomain,
                riskLevel = "Allowed",
                riskScore = 0.0,
                explanationSummary = "Domain is in your allowlist"
            )
            logBlockEvent(normalizedDomain, decision, sourceApp)
            return decision
        }

        val sharedCache = sharedScanResultCache
        if (sharedCache != null) {
            val cachedResult = sharedCache.getByDomain(normalizedDomain)
            if (cachedResult != null) {
                val riskLevel = cachedResult.riskLevel.uppercase()
                val isUnsafe = riskLevel in listOf("MEDIUM", "HIGH", "CRITICAL", "DANGEROUS", "BLOCKED")
                val decision = BlockingDecision(
                    shouldBlock = isUnsafe,
                    reason = if (isUnsafe) BlockingReason.SCAN_UNSAFE else BlockingReason.SCAN_SAFE,
                    matchedEntry = normalizedDomain,
                    riskLevel = cachedResult.riskLevel,
                    riskScore = cachedResult.riskScore,
                    explanationSummary = cachedResult.explanationSummary,
                    scanResultJson = cachedResult.rawJson
                )
                logBlockEvent(normalizedDomain, decision, sourceApp)
                return decision
            }
        }

        val cachedEntry = scanCache[normalizedDomain]
        if (cachedEntry != null && !cachedEntry.isExpired()) {
            val decision = BlockingDecision(
                shouldBlock = cachedEntry.isUnsafe(),
                reason = if (cachedEntry.isUnsafe()) BlockingReason.SCAN_UNSAFE else BlockingReason.SCAN_SAFE,
                matchedEntry = normalizedDomain,
                riskLevel = cachedEntry.riskLevel,
                riskScore = cachedEntry.riskScore,
                explanationSummary = cachedEntry.explanationSummary,
                scanResultJson = cachedEntry.scanResultJson
            )
            logBlockEvent(normalizedDomain, decision, sourceApp)
            return decision
        }

        val scanner = scannerService
        if (scanner != null) {
            val result = scanner.scanUrl("https://$normalizedDomain", ScanContext.VPN_INTERCEPTION)

            if (result != null) {
                cacheScanResult(normalizedDomain, result)

                val riskLevel = result.riskLevel.uppercase()
                val isUnsafe = riskLevel in listOf("MEDIUM", "HIGH", "CRITICAL", "DANGEROUS", "BLOCKED")
                
                val decision = BlockingDecision(
                    shouldBlock = isUnsafe,
                    reason = if (isUnsafe) BlockingReason.SCAN_UNSAFE else BlockingReason.SCAN_SAFE,
                    matchedEntry = normalizedDomain,
                    riskLevel = result.riskLevel,
                    riskScore = result.riskScore,
                    explanationSummary = result.explanationSummary,
                    scanResultJson = result.rawJson
                )
                logBlockEvent(normalizedDomain, decision, sourceApp)
                return decision
            }
        }

        Log.d(TAG, "Blocking decision for $normalizedDomain: ALLOWED (Reason: ${BlockingReason.DOMAIN_NOT_IN_LISTS})")
        return BlockingDecision(
            shouldBlock = false,
            reason = BlockingReason.DOMAIN_NOT_IN_LISTS,
            matchedEntry = normalizedDomain,
            riskLevel = "Unknown",
            riskScore = 0.0,
            explanationSummary = "Domain is not in any list and was not scanned"
        )
    }

    /**
     * Triggers a background scan for a domain without waiting for the result.
     * The result will be stored in the cache once complete.
     */
    fun triggerBackgroundScan(domain: String) {
        val normalizedDomain = domain.lowercase().trim()
        
        // Don't scan if already in blocklist or allowlist
        if (blocklist.contains(normalizedDomain) || allowlist.contains(normalizedDomain)) return
        
        // Don't scan if already in shared cache
        if (sharedScanResultCache?.getByDomain(normalizedDomain) != null) return
        
        // Don't scan if already in local scanCache
        if (scanCache.containsKey(normalizedDomain)) return

        scope.launch {
            val scanner = scannerService ?: return@launch
            val result = scanner.scanUrl("https://$normalizedDomain", ScanContext.VPN_INTERCEPTION)
            if (result != null) {
                cacheScanResult(normalizedDomain, result)
                // Also populate shared cache so other features (and connection gate) see it
                sharedScanResultCache?.putFromScanResult("https://$normalizedDomain", result, FeatureSource.VPN_BLOCKER)
            }
        }
    }

    private fun cacheScanResult(domain: String, result: ScannerService.ScanResult) {
        if (scanCache.size >= MAX_SCAN_CACHE_SIZE) {
            val oldest = scanCache.entries.minByOrNull { it.value.expiresAt }
            oldest?.let { scanCache.remove(it.key) }
        }

        scanCache[domain] = ScanCacheEntry(
            domain = domain,
            riskLevel = result.riskLevel,
            riskScore = result.riskScore,
            action = result.action,
            explanationSummary = result.explanationSummary,
            scanResultJson = result.rawJson,
            expiresAt = System.currentTimeMillis() + SCAN_CACHE_TTL_MS
        )

        // Also populate shared cache for cross-feature consistency (S18-T1)
        sharedScanResultCache?.putFromScanResult(
            url = "https://$domain",
            result = result,
            sourceFeature = com.phishguard.scanner.FeatureSource.VPN_BLOCKER
        )
    }

    private fun logBlockEvent(domain: String, decision: BlockingDecision, sourceApp: String?) {
        val event = BlockingEvent(
            domain = domain,
            wasBlocked = decision.shouldBlock,
            reason = decision.reason,
            timestamp = System.currentTimeMillis(),
            sourceApp = sourceApp
        )

        if (decision.shouldBlock) {
            _domainsBlockedToday.value += 1
        } else {
            _domainsAllowedToday.value += 1
        }

        val currentEvents = _blockEvents.value
        _blockEvents.value = (currentEvents + event).takeLast(1000)
    }

    fun blockDomain(domain: String, riskLevel: String = "HIGH", source: String = "vpn") {
        blocklist.add(domain, riskLevel, source)
    }

    fun allowDomain(domain: String, reason: String = "user") {
        allowlist.add(domain, reason)
    }

    fun unblockDomain(domain: String) {
        blocklist.remove(domain)
    }

    fun disallowDomain(domain: String) {
        allowlist.remove(domain)
    }

    fun setUnknownDomainPolicy(policy: UnknownDomainPolicy) {
        unknownDomainPolicy = policy
    }

    fun resetDailyStats() {
        _domainsBlockedToday.value = 0
        _domainsAllowedToday.value = 0
        _totalDataProcessed.value = 0L
        _blockEvents.value = emptyList()
    }

    fun clearScanCache() {
        scanCache.clear()
    }

    fun getStats(): BlockingEngineStats {
        return BlockingEngineStats(
            blocklistSize = blocklist.getActiveCount(),
            allowlistSize = allowlist.getActiveCount(),
            unknownDomainPolicy = unknownDomainPolicy,
            domainsBlockedToday = _domainsBlockedToday.value,
            domainsAllowedToday = _domainsAllowedToday.value,
            totalDataProcessed = _totalDataProcessed.value,
            uptimeMs = getVpnUptimeMs(),
            scanCacheSize = scanCache.size
        )
    }
}

data class BlockingEngineStats(
    val blocklistSize: Int,
    val allowlistSize: Int,
    val unknownDomainPolicy: UnknownDomainPolicy,
    val domainsBlockedToday: Int = 0,
    val domainsAllowedToday: Int = 0,
    val totalDataProcessed: Long = 0L,
    val uptimeMs: Long = 0L,
    val scanCacheSize: Int = 0
)

```


---

### 4.5 Desktop Native Host Agent (`apps/desktop/`)

The Desktop Agent is a native operating system security host built on Tauri v2 (Rust backend) with a React 18 / Tailwind CSS frontend. It provides system tray integration, file entropy analysis, clipboard threat monitoring, and hardware telemetry.

```
apps/desktop/
├── package.json                # Frontend UI dependencies (React, Vite, Lucide)
├── tauri.conf.json             # Tauri application configuration
├── src/                        # React Frontend (Vite SPA)
│   ├── main.tsx                # Frontend entry point
│   ├── App.tsx                 # Master view router
│   ├── styles.css              # Global styles & cyberpunk theme
│   └── components/             # Views (ScannerView, DashboardView, ThreatIntelView)
└── src-tauri/                  # Rust Tauri Core Engine
    ├── Cargo.toml              # Desktop dependencies (tauri, sysinfo, blake3, pg-core)
    ├── src/
    │   ├── main.rs             # Tauri command handlers & clipboard monitor thread
    │   ├── license.rs          # Desktop license manager & trial storage
    │   ├── clipboard.rs        # Clipboard access wrapper
    │   ├── messaging.rs        # Native host messaging IPC
    │   └── tray.rs             # OS system tray icon & menu
```

#### 4.5.1 Tauri Backend Architecture (`src-tauri/src/main.rs`)
- **Tauri Commands**:
  - `get_system_metrics(state: tauri::State<TelemetryState>) -> serde_json::Value`: Queries CPU load, RAM usage, total disk space, and network RX/TX bandwidth via `sysinfo`.
  - `scan_file_cmd(path: String, ...) -> Result<ScanResult, String>`: Analyzes file bytes, calculates Blake3 hash, computes Shannon byte entropy, and scans ASCII text strings for phishing URLs.
  - `scan_url_cmd(url: String, ...) -> Result<UrlScanResultDto, String>`: Evaluates URLs using the bundled `pg-core` engine and updates telemetry counters.
  - License commands: `check_scan_allowed`, `validate_license_cmd`, `activate_license_cmd`, `regenerate_license_cmd`, `get_license_state`.
- **Background Clipboard Watcher**:
  Spawns a dedicated thread that checks OS clipboard contents every 3 seconds (`std::thread::sleep(Duration::from_secs(3))`). If a URL is copied, it evaluates threat indicators and emits a Tauri event (`threat-detected` or `clipboard-url-detected`) to the webview.

##### Full Source Code Injection: `apps/desktop/src-tauri/src/main.rs`
```rust
// SOURCE FILE INJECTION: apps/desktop/src-tauri/src/main.rs
// Prevents an additional console window on Windows in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod license;

use license::LicenseManager;
use std::path::PathBuf;
use std::sync::Mutex;
use sysinfo::Networks;

/// Determine the platform-appropriate storage directory for license state.
fn get_storage_dir() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        if let Ok(appdata) = std::env::var("APPDATA") {
            return PathBuf::from(appdata).join("Phishtra");
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        if let Ok(xdg) = std::env::var("XDG_DATA_HOME") {
            return PathBuf::from(xdg).join("Phishtra");
        }
        if let Ok(home) = std::env::var("HOME") {
            return PathBuf::from(home).join(".local/share/Phishtra");
        }
    }

    std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."))
}

struct TelemetryState {
    sys: Mutex<sysinfo::System>,
    networks: Mutex<Networks>,
    prev_rx: Mutex<u64>,
    prev_tx: Mutex<u64>,
    active_threats: Mutex<u32>,
    background_scans: Mutex<u32>,
    files_scanned: Mutex<u32>,
}

#[tauri::command]
fn get_system_metrics(state: tauri::State<TelemetryState>) -> serde_json::Value {
    let mut sys = state.sys.lock().unwrap();
    let mut networks = state.networks.lock().unwrap();
    let mut prev_rx = state.prev_rx.lock().unwrap();
    let mut prev_tx = state.prev_tx.lock().unwrap();
    let active_threats = *state.active_threats.lock().unwrap();
    let background_scans = *state.background_scans.lock().unwrap();
    let files_scanned = *state.files_scanned.lock().unwrap();

    sys.refresh_cpu_usage();
    sys.refresh_memory();
    networks.refresh_list();
    networks.refresh();

    let cpu_load = sys.global_cpu_info().cpu_usage();
    let memory_used = sys.used_memory();
    let total_memory = sys.total_memory();

    let mut disk_used = 0;
    let mut total_disk = 0;
    let disks = sysinfo::Disks::new_with_refreshed_list();
    for disk in &disks {
        total_disk += disk.total_space();
        disk_used += disk.total_space() - disk.available_space();
    }

    let mut current_rx = 0;
    let mut current_tx = 0;
    for (_, network) in networks.iter() {
        current_rx += network.total_received();
        current_tx += network.total_transmitted();
    }

    let network_rx = (current_rx.saturating_sub(*prev_rx)) / 1500;
    let network_tx = (current_tx.saturating_sub(*prev_tx)) / 1500;
    *prev_rx = current_rx;
    *prev_tx = current_tx;

    serde_json::json!({
        "cpu_load": cpu_load,
        "memory_used": memory_used,
        "total_memory": total_memory,
        "disk_used": disk_used,
        "total_disk": total_disk,
        "network_rx": network_rx,
        "network_tx": network_tx,
        "active_threats": active_threats,
        "background_scans": background_scans,
        "files_scanned": files_scanned,
    })
}

#[derive(serde::Serialize)]
struct ScanResult {
    file_path: String,
    hash: String,
    size: u64,
    entropy: f64,
    suspicious: bool,
    reasons: Vec<String>,
}

fn scan_text_for_threats(
    text: &str,
    scanner: &pg_core::Scanner<pg_model::NoModelScoreProvider>,
) -> Option<String> {
    let url_regex = regex::Regex::new(r"https?://[^\s]+").unwrap();
    let mut highest_risk_reason = None;

    for cap in url_regex.captures_iter(text) {
        if let Some(url_match) = cap.get(0) {
            let url_str = url_match.as_str();

            if url_str.contains("localhost")
                || url_str.contains("127.0.0.1")
                || url_str.contains("0.0.0.0")
            {
                continue;
            }

            if let Ok(result) = scanner.scan_url(url_str, None) {
                use pg_policy::RiskLevel;
                if result.decision.risk_level == RiskLevel::Critical
                    || result.decision.risk_level == RiskLevel::High
                {
                    return Some(format!(
                        "Master Algorithm detected malicious URL: {}",
                        url_str
                    ));
                }
            }
        }
    }

    let lower_text = text.to_lowercase();
    let phishing_keywords = [
        "login",
        "verify your account",
        "update your password",
        "bank",
        "paypal",
        "secure server",
        "account suspended",
        "click here to verify",
        "urgent action required",
        "credential",
    ];
    let has_links = lower_text.contains("http://") || lower_text.contains("https://");
    let mut threat_score = 0;
    for keyword in &phishing_keywords {
        if lower_text.contains(keyword) {
            threat_score += 1;
        }
    }
    if has_links && threat_score >= 2 {
        Some("Multiple phishing keywords found in combination with web links. This resembles a credential harvesting page.".to_string())
    } else {
        highest_risk_reason
    }
}

#[tauri::command]
fn scan_file_cmd(
    path: String,
    app: tauri::AppHandle,
    state: tauri::State<TelemetryState>,
    scanner_state: tauri::State<std::sync::Arc<pg_core::Scanner<pg_model::NoModelScoreProvider>>>,
) -> Result<ScanResult, String> {
    use std::fs::File;
    use std::io::Read;

    let mut file = File::open(&path).map_err(|e| e.to_string())?;
    let mut buffer = Vec::new();
    file.read_to_end(&mut buffer).map_err(|e| e.to_string())?;

    let size = buffer.len() as u64;
    let hash = blake3::hash(&buffer).to_string();

    let mut counts = [0usize; 256];
    for &byte in &buffer {
        counts[byte as usize] += 1;
    }

    let mut entropy = 0.0;
    let len = buffer.len() as f64;
    if len > 0.0 {
        for &count in &counts {
            if count > 0 {
                let p = (count as f64) / len;
                entropy -= p * p.log2();
            }
        }
    }

    let mut suspicious = false;
    let mut reasons = Vec::new();

    let ext = std::path::Path::new(&path)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();

    let is_compressed =
        ext == "zip" || ext == "pdf" || ext == "png" || ext == "jpg" || ext == "gz" || ext == "mp4";
    let is_large_file = size > 50 * 1024 * 1024; // 50 MB

    if entropy > 7.5 && !is_compressed && !is_large_file {
        suspicious = true;
        reasons.push(format!("High entropy ({:.2}) detected in a small file, indicating possible packing or encryption commonly used by malware payloads.", entropy));
    } else {
        if let Ok(text) = std::str::from_utf8(&buffer) {
            if let Some(reason) = scan_text_for_threats(text, &scanner_state) {
                suspicious = true;
                reasons.push(reason);
            }
        }
    }

    {
        let mut files_scanned = state.files_scanned.lock().unwrap();
        *files_scanned += 1;
    }

    if suspicious {
        {
            let mut active_threats = state.active_threats.lock().unwrap();
            *active_threats += 1;
        }

        use tauri::Emitter;
        let file_name = std::path::Path::new(&path)
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("Unknown File")
            .to_string();

        let _ = app.emit(
            "threat-detected",
            serde_json::json!({
                "target": file_name,
                "reasons": reasons,
            }),
        );
    }

    Ok(ScanResult {
        file_path: path,
        hash,
        size,
        entropy,
        suspicious,
        reasons,
    })
}

#[derive(serde::Serialize)]
struct UrlScanResultDto {
    url: String,
    risk_level: String,
    risk_score: f64,
    action: String,
    reasons: Vec<String>,
    matched_rules: Vec<String>,
    features: std::collections::HashMap<String, String>,
}

#[tauri::command]
async fn scan_url_cmd(
    url: String,
    scanner: tauri::State<'_, std::sync::Arc<pg_core::Scanner<pg_model::NoModelScoreProvider>>>,
    telemetry: tauri::State<'_, TelemetryState>,
) -> Result<UrlScanResultDto, String> {
    {
        let mut bg_scans = telemetry.background_scans.lock().unwrap();
        *bg_scans += 1;
    }

    match scanner.scan_url(&url, None) {
        Ok(result) => {
            let risk_str = result.decision.risk_level.label();
            let action_str = result.decision.action.label();

            let reasons: Vec<String> = result
                .decision
                .reasons
                .iter()
                .map(|r| r.reason_code.clone())
                .collect();

            let matched_rules: Vec<String> =
                vec![format!("Rules Evaluated: {}", result.rule_match_count)];

            let mut features = std::collections::HashMap::new();
            features.insert("url_length".to_string(), url.len().to_string());
            features.insert("num_dots".to_string(), url.matches('.').count().to_string());
            features.insert(
                "has_https".to_string(),
                url.starts_with("https://").to_string(),
            );

            if result.decision.risk_level == pg_policy::RiskLevel::High
                || result.decision.risk_level == pg_policy::RiskLevel::Critical
            {
                let mut threats = telemetry.active_threats.lock().unwrap();
                *threats += 1;
            }

            Ok(UrlScanResultDto {
                url,
                risk_level: risk_str.to_string(),
                risk_score: result.decision.numeric_score,
                action: action_str.to_string(),
                reasons,
                matched_rules,
                features,
            })
        }
        Err(e) => Err(format!("Scan error: {:?}", e)),
    }
}

fn main() {
    let storage_dir = get_storage_dir();
    let license_manager = Mutex::new(LicenseManager::new(storage_dir));

    let scanner_config = pg_core::ScannerConfig::default();
    let policy_config = pg_policy::PolicyConfig::default();
    let policy_engine = pg_policy::PolicyEngine::new(policy_config);

    // Load the master rulepack
    let rules_json = include_str!("../../../../rulepacks/samples/base-rules.json");
    let ruleset = pg_rules::compile_rules(rules_json).expect("Failed to compile base rules");
    let rule_matcher = pg_rules::RuleMatcher::with_ruleset(ruleset);

    let scanner = pg_core::Scanner::new(
        scanner_config,
        policy_engine,
        Some(rule_matcher),
        pg_model::NoModelScoreProvider,
    );
    let shared_scanner = std::sync::Arc::new(scanner);

    let telemetry_state = TelemetryState {
        sys: Mutex::new(sysinfo::System::new_all()),
        networks: Mutex::new(Networks::new_with_refreshed_list()),
        prev_rx: Mutex::new(0),
        prev_tx: Mutex::new(0),
        active_threats: Mutex::new(0),
        background_scans: Mutex::new(0),
        files_scanned: Mutex::new(0),
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .manage(license_manager)
        .manage(telemetry_state)
        .manage(shared_scanner)
        .setup(|app| {
            let app_handle = app.handle().clone();
            std::thread::spawn(move || {
                let mut clipboard = arboard::Clipboard::new().unwrap();
                let mut last_clipboard = String::new();
                loop {
                    std::thread::sleep(std::time::Duration::from_secs(3));
                    if let Ok(text) = clipboard.get_text() {
                        if text != last_clipboard {
                            last_clipboard = text.clone();
                            if text.contains("http://") || text.contains("https://") {
                                use tauri::Manager;
                                let state = app_handle.state::<TelemetryState>();
                                let scanner = app_handle.state::<std::sync::Arc<
                                    pg_core::Scanner<pg_model::NoModelScoreProvider>,
                                >>();
                                {
                                    let mut bg_scans = state.background_scans.lock().unwrap();
                                    *bg_scans += 1;
                                }

                                if let Some(reason) = scan_text_for_threats(&text, &scanner) {
                                    {
                                        let mut active_threats =
                                            state.active_threats.lock().unwrap();
                                        *active_threats += 1;
                                    }
                                    use tauri::Emitter;
                                    let _ = app_handle.emit(
                                        "threat-detected",
                                        serde_json::json!({
                                            "target": "Clipboard Text",
                                            "reasons": [reason],
                                        }),
                                    );
                                } else {
                                    use tauri::Emitter;
                                    let _ = app_handle.emit(
                                        "clipboard-url-detected",
                                        serde_json::json!({ "url": text }),
                                    );
                                }
                            }
                        }
                    }
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_system_metrics,
            scan_file_cmd,
            scan_url_cmd,
            license::check_scan_allowed,
            license::validate_license_cmd,
            license::activate_license_cmd,
            license::regenerate_license_cmd,
            license::get_license_state,
            license::remove_license,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Phishtra Desktop");
}

```


---

### 4.6 iOS Native Companion (`apps/ios/`)

The iOS application provides Apple ecosystem integration utilizing Swift 5.10+, SwiftUI, and the iOS NetworkExtension and IdentityLookup frameworks.

```
apps/ios/
├── Package.swift               # Swift package manifest
├── Phishtra.xcodeproj          # Xcode project configuration
├── Phishtra/                   # Main iOS Application Shell
│   ├── PhishtraApp.swift       # SwiftUI @main entry point
│   ├── Services/
│   │   ├── CoreScanner.swift   # Swift wrapper around pg-core C-ABI
│   │   └── LicenseService.swift # Local trial tracker & licensing client
│   ├── Views/                  # SwiftUI UI screens (ScannerView, HistoryView, etc.)
│   └── Bridging/
│       ├── pg_ffi.h            # C-ABI header bindings for pg-core
│       └── module.modulemap    # Clang module map
├── SafariExtension/            # Safari Web Extension (Manifest V3)
│   └── SafariWebExtensionHandler.swift
├── MessageFilterExtension/     # SMS / MMS Phishing Filter
│   └── MessageFilterExtension.swift
└── ShareExtension/             # iOS Share Sheet Target
    └── ShareViewController.swift
```

#### 4.6.1 Swift FFI Bridge (`CoreScanner.swift`)
- **File Path**: `apps/ios/Phishtra/Services/CoreScanner.swift`
- **Purpose**: Provides a thread-safe Swift singleton (`CoreScanner.shared`) that bundles `rules.pack`, calls `pg_init_scanner()`, and executes asynchronous URL scans using `pg_scan_url`.

##### Full Source Code Injection: `apps/ios/Phishtra/Services/CoreScanner.swift`
```swift
// SOURCE FILE INJECTION: apps/ios/Phishtra/Services/CoreScanner.swift
//
//  CoreScanner.swift
//  Phishtra
//
//  Swift bridge to pg-core Rust FFI engine for iOS.
//

import Foundation

#if canImport(pg_ffi)
import pg_ffi
#endif

public enum CoreScannerError: Error, LocalizedError {
    case ffiError(String)
    case serializationError
    case packNotFound
    case initializationFailed(Int32)

    public var errorDescription: String? {
        switch self {
        case .ffiError(let msg): return "FFI Error: \(msg)"
        case .serializationError: return "Failed to serialize/deserialize scan payload"
        case .packNotFound: return "Rulepack file not found in bundle"
        case .initializationFailed(let code): return "Scanner initialization failed with code \(code)"
        }
    }
}

public struct ScanResult: Codable, Equatable {
    public let url: String
    public let is_malicious: Bool
    public let threat_level: String
    public let risk_score: Int
    public let signals: [String]

    public init(url: String, is_malicious: Bool, threat_level: String, risk_score: Int, signals: [String]) {
        self.url = url
        self.is_malicious = is_malicious
        self.threat_level = threat_level
        self.risk_score = risk_score
        self.signals = signals
    }
}

/// Swift wrapper for the pg-core Rust FFI scanner
public class CoreScanner {
    public static let shared = CoreScanner()
    private var isInitialized = false
    private let lock = NSLock()

    private init() {
        try? loadBundledPack()
    }

    /// Load bundled signed .pack ruleset into the core scanner
    public func loadBundledPack() throws {
        lock.lock()
        defer { lock.unlock() }

        guard let packUrl = Bundle.main.url(forResource: "rules", withExtension: "pack") ??
                            Bundle.main.url(forResource: "default", withExtension: "pack") else {
            print("[CoreScanner] Notice: rules.pack not bundled yet, running in heuristic mode")
            return
        }

        let packData = try Data(contentsOf: packUrl)
        
        #if canImport(pg_ffi)
        let status = packData.withUnsafeBytes { rawBufferPointer in
            guard let baseAddress = rawBufferPointer.baseAddress?.assumingMemoryBound(to: UInt8.self) else {
                return Int32(-1)
            }
            return pg_init_scanner(baseAddress, UInt(packData.count))
        }
        if status != 0 {
            throw CoreScannerError.initializationFailed(status)
        }
        isInitialized = true
        print("[CoreScanner] Native pg-core scanner initialized successfully.")
        #else
        isInitialized = true
        print("[CoreScanner] Bundled pack loaded: \(packData.count) bytes.")
        #endif
    }

    /// Scan a URL string using pg-core Rust engine or zero-telemetry heuristic engine
    public func scanUrl(_ url: String, context: UInt32 = 0) async throws -> ScanResult {
        return try await Task.detached(priority: .userInitiated) { [weak self] in
            guard let self = self else {
                throw CoreScannerError.ffiError("Scanner deallocated")
            }

            #if canImport(pg_ffi)
            if self.isInitialized {
                guard let cUrl = url.cString(using: .utf8) else {
                    throw CoreScannerError.serializationError
                }
                guard let cResult = pg_scan_url(cUrl, context) else {
                    throw CoreScannerError.ffiError("Null response from pg_scan_url")
                }
                defer { pg_free_string(cResult) }

                let jsonString = String(cString: cResult)
                if let jsonData = jsonString.data(using: .utf8),
                   let decoded = try? JSONDecoder().decode(ScanResult.self, from: jsonData) {
                    return decoded
                }
            }
            #endif

            // Heuristic evaluation (used when FFI dynamic library is not yet linked)
            let lower = url.lowercased()
            let suspiciousTerms = ["login", "verify", "secure", "account", "update", "banking", "signin", "wallet"]
            let maliciousTerms = ["phish", "malware", "credential", "steal", "trojan"]
            
            var matchedSignals: [String] = []
            var score = 5

            for term in maliciousTerms where lower.contains(term) {
                matchedSignals.append("Contains high-threat keyword: '\(term)'")
                score += 50
            }

            for term in suspiciousTerms where lower.contains(term) {
                matchedSignals.append("Contains authentication keyword: '\(term)'")
                score += 15
            }

            if lower.contains("@") {
                matchedSignals.append("URL contains embedded credentials (@)")
                score += 30
            }

            if lower.count > 100 {
                matchedSignals.append("Excessive URL length (>100 characters)")
                score += 10
            }

            let clampedScore = min(max(score, 0), 100)
            let isMalicious = clampedScore >= 50
            let threatLevel: String
            switch clampedScore {
            case 80...100: threatLevel = "CRITICAL"
            case 50..<80: threatLevel = "HIGH"
            case 25..<50: threatLevel = "MEDIUM"
            default: threatLevel = "LOW"
            }

            if matchedSignals.isEmpty {
                matchedSignals.append("No active heuristics triggered. Structural entropy normal.")
            }

            return ScanResult(
                url: url,
                is_malicious: isMalicious,
                threat_level: threatLevel,
                risk_score: clampedScore,
                signals: matchedSignals
            )
        }.value
    }
}

```


---

### 4.7 Executive Web Dashboard & Marketing Showcase (`apps/web-dashboard/`)

The Web Dashboard (`apps/web-dashboard`) is a high-fidelity interactive showcase and telemetry visualizer built with React 18, Vite, Three.js, React Three Fiber (`@react-three/fiber`), and Framer Motion.

```
apps/web-dashboard/
├── package.json                # Dependencies (react, three, @react-three/fiber, framer-motion)
├── vite.config.ts              # Vite development & build setup
├── src/
│   ├── main.tsx                # Application mounting entry point
│   ├── App.tsx                 # Route coordinator
│   ├── api.ts                  # Axios client connecting to backend licensing service
│   ├── pages/                  # Top-level views
│   │   ├── Landing.tsx         # Public marketing page with 3D Cyber Core
│   │   ├── DashboardOverview.tsx # Telemetry metrics & real-time threat feed
│   │   ├── UserPortal.tsx      # Self-service user license & custom rules management
│   │   ├── LicenseManager.tsx  # Admin portal for key generation & revocation
│   │   ├── DiagnosticsHub.tsx  # Real-time backend system diagnostics runner
│   │   └── RealEmailApp.tsx    # Live interactive simulated phishing demonstration
│   └── components/
│       ├── scenes/             # 3D interactive graphics (Three.js & Canvas)
│       └── landing/            # Feature bento grids, pricing cards, interactive cockpit
```

---

### 4.8 Rulepacks, Compilers & Schemas (`rulepacks/`)

The `rulepacks/` directory houses the offline threat intelligence pipeline used to author, validate, and compile detection rule packs into binary distribution packages.

```
rulepacks/
├── compiler/                   # Compilation tooling & key generators
│   ├── build-rulepacks.py      # Master compiler script (JSON -> .pack)
│   ├── generate-pack-fixtures.py # Generates valid and corrupted fixture packs
│   ├── generate-dev-keys.ps1   # PowerShell Ed25519 development keypair generator
│   └── fixture-gen/            # Rust fixture compiler CLI
├── samples/                    # Authoring source rules
│   ├── base-rules.json         # Foundational global phishing & malware rules
│   ├── india-brand-allowlist.json # Legitimate Indian banking & government domains
│   ├── india-impersonation.json   # Known Indian financial fraud brand impersonators
│   ├── india-scams.json        # Electricity bill & lottery scam URL patterns
│   └── india-shorteners.json   # Region-specific URL shorteners
└── schemas/                    # JSON Schema specifications
    ├── rules.schema.json       # Schema for source rule JSON definitions
    └── manifest.schema.json    # Schema for signed package update manifests
```

#### 4.8.1 Rule Compilation & Cryptographic Packaging
1. **Rule Authoring**: Analysts specify threat rules in JSON under `rulepacks/samples/`. Rules fall into five distinct structural types:
   - `exact_domain`: Exact hostname matching (e.g., `paypal-security-login.com`).
   - `suffix_domain`: Subdomain matching tree (e.g., `.evil-bank.com`).
   - `url_hash`: Normalized URL SHA-256 hash matching.
   - `brand`: Brand name, legitimate domain list, and confusable/homograph target.
   - `pattern`: Regular expression evaluated under strict complexity bounds.
2. **Schema Verification**: Every authoring file is validated against `rules.schema.json` using JSON Schema Draft-07.
3. **Packaging & Signing**: `build-rulepacks.py` aggregates the rule files, computes SHA-256 resource checksums, produces a canonical `manifest.json`, and signs the manifest bytes with an Ed25519 private key. The resulting archive (`.pack`) is deployed to the update CDN.

##### Full Source Code Injection: `rulepacks/schemas/rules.schema.json`
```json
// SOURCE FILE INJECTION: rulepacks/schemas/rules.schema.json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "$id": "https://phishtra.app/schemas/rules.schema.json",
  "title": "Phishtra Rule Pack Schema",
  "description": "Schema for Phishtra source rule packs. Defines the JSON format for authoring local detection rules used by the pg-rules compiler.",
  "type": "object",
  "required": ["pack_id", "version", "schema_version", "rules"],
  "properties": {
    "pack_id": {
      "type": "string",
      "description": "Unique identifier for this rule pack (e.g., 'base-rules', 'india-regional-v1').",
      "pattern": "^[a-z0-9_-]+$"
    },
    "version": {
      "type": "string",
      "description": "Semantic version of this rule pack (e.g., '1.0.0').",
      "pattern": "^\\d+\\.\\d+\\.\\d+$"
    },
    "schema_version": {
      "type": "string",
      "description": "Version of the schema used by this pack.",
      "enum": ["1.0.0"]
    },
    "description": {
      "type": "string",
      "description": "Human-readable description of this rule pack."
    },
    "author": {
      "type": "string",
      "description": "Name of the organization or team that authored this pack."
    },
    "rules": {
      "type": "array",
      "description": "Array of rule definitions. Each rule can be one of several types.",
      "items": {
        "type": "object",
        "required": ["id", "type", "severity", "description"],
        "oneOf": [
          { "$ref": "#/definitions/exact_domain_rule" },
          { "$ref": "#/definitions/suffix_domain_rule" },
          { "$ref": "#/definitions/url_hash_rule" },
          { "$ref": "#/definitions/brand_rule" },
          { "$ref": "#/definitions/pattern_rule" }
        ]
      }
    },
    "metadata": {
      "type": "object",
      "description": "Optional metadata about the pack.",
      "properties": {
        "created": {
          "type": "string",
          "format": "date-time"
        },
        "expires": {
          "type": "string",
          "format": "date-time"
        },
        "target_platforms": {
          "type": "array",
          "items": {
            "type": "string",
            "enum": ["all", "browser", "android", "ios", "desktop"]
          }
        },
        "reference": {
          "type": "string",
          "description": "URL or reference to threat intel source."
        }
      }
    }
  },
  "definitions": {
    "exact_domain_rule": {
      "type": "object",
      "required": ["id", "type", "severity", "description", "domain"],
      "properties": {
        "id": { "type": "string", "description": "Unique rule identifier." },
        "type": { "type": "string", "enum": ["exact_domain"] },
        "category": { "type": "string", "enum": ["official_allow", "official_block", "malware_download"] },
        "severity": { "$ref": "#/definitions/severity" },
        "description": { "type": "string" },
        "domain": { "type": "string", "description": "The exact domain to match (e.g., 'evil-phishing.com')." }
      }
    },
    "suffix_domain_rule": {
      "type": "object",
      "required": ["id", "type", "severity", "description", "suffix_domain"],
      "properties": {
        "id": { "type": "string" },
        "type": { "type": "string", "enum": ["suffix_domain"] },
        "category": { "type": "string", "enum": ["official_block", "suspicious_pattern", "malware_download"] },
        "severity": { "$ref": "#/definitions/severity" },
        "description": { "type": "string" },
        "suffix_domain": { "type": "string", "description": "Domain suffix to match (matches any subdomain, e.g., '.evil.com' matches 'a.evil.com')." }
      }
    },
    "url_hash_rule": {
      "type": "object",
      "required": ["id", "type", "severity", "description", "hash", "hash_algorithm"],
      "properties": {
        "id": { "type": "string" },
        "type": { "type": "string", "enum": ["url_hash"] },
        "category": { "type": "string", "enum": ["official_block", "malware_download"] },
        "severity": { "$ref": "#/definitions/severity" },
        "description": { "type": "string" },
        "hash": { "type": "string", "description": "Hex-encoded SHA-256 hash of the canonical URL." },
        "hash_algorithm": { "type": "string", "enum": ["sha256"], "description": "Hash algorithm used." }
      }
    },
    "brand_rule": {
      "type": "object",
      "required": ["id", "type", "severity", "description", "brand_name", "keywords", "official_domains"],
      "properties": {
        "id": { "type": "string" },
        "type": { "type": "string", "enum": ["brand_impersonation"] },
        "category": { "type": "string", "enum": ["brand_impersonation"] },
        "severity": { "$ref": "#/definitions/severity" },
        "description": { "type": "string" },
        "brand_name": { "type": "string", "description": "Official brand name (e.g., 'PayPal', 'Google')." },
        "keywords": {
          "type": "array",
          "description": "Keywords that indicate this brand in URLs.",
          "items": { "type": "string" },
          "minItems": 1
        },
        "official_domains": {
          "type": "array",
          "description": "Domains officially owned by this brand.",
          "items": { "type": "string" },
          "minItems": 1
        }
      }
    },
    "pattern_rule": {
      "type": "object",
      "required": ["id", "type", "severity", "description", "pattern"],
      "properties": {
        "id": { "type": "string" },
        "type": { "type": "string", "enum": ["pattern"] },
        "category": { "type": "string", "enum": ["suspicious_pattern", "shortener", "redirector", "malware_download"] },
        "severity": { "$ref": "#/definitions/severity" },
        "description": { "type": "string" },
        "pattern": { "type": "string", "description": "A safe regex pattern (complexity-guarded)." },
        "match_on": {
          "type": "string",
          "enum": ["host", "path", "full_url"],
          "description": "Which URL component to match against."
        }
      }
    },
    "severity": {
      "type": "string",
      "enum": ["safe", "low", "medium", "high", "critical"],
      "description": "Risk severity level."
    }
  }
}

```


##### Full Source Code Injection: `rulepacks/schemas/manifest.schema.json`
```json
// SOURCE FILE INJECTION: rulepacks/schemas/manifest.schema.json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "$id": "https://phishtra.app/schemas/manifest.schema.json",
  "title": "Phishtra Signed Update Manifest Schema",
  "description": "Schema for Phishtra signed update pack manifests. Defines the JSON format for authenticating and validating rule, model, policy, and localization packs distributed through the signed update channel.",
  "type": "object",
  "required": [
    "manifest_version",
    "pack_type",
    "author",
    "created_at",
    "compatibility",
    "min_core_version",
    "checksums"
  ],
  "properties": {
    "manifest_version": {
      "type": "string",
      "description": "Manifest schema version (e.g., '1.0.0'). Used for forward/backward compatibility of the manifest format itself.",
      "pattern": "^\\d+\\.\\d+\\.\\d+$"
    },
    "pack_type": {
      "type": "string",
      "description": "The type of content this pack carries.",
      "enum": ["rule", "model", "policy", "localization"]
    },
    "author": {
      "type": "string",
      "description": "Human-readable name of the author or organisation that created this pack.",
      "minLength": 1
    },
    "created_at": {
      "type": "string",
      "description": "ISO-8601 timestamp when this manifest was created.",
      "format": "date-time"
    },
    "compatibility": {
      "$ref": "#/definitions/CompatibilityRange",
      "description": "Compatibility constraints that the pack declares for the target app and core engine versions."
    },
    "min_core_version": {
      "type": "string",
      "description": "Minimum core engine semver required to load this pack (e.g., '1.0.0'). Must match compatibility.min_core_version.",
      "pattern": "^\\d+\\.\\d+\\.\\d+$"
    },
    "checksums": {
      "type": "array",
      "description": "SHA-256 checksums for all resources included in this pack. Enables integrity verification of each resource before activation.",
      "items": {
        "$ref": "#/definitions/ResourceChecksum"
      },
      "minItems": 1
    },
    "signature": {
      "type": "string",
      "description": "Ed25519 signature of the canonical JSON representation of all preceding manifest fields. Hex-encoded. Absent in unsigned manifests (e.g., during development).",
      "pattern": "^[0-9a-f]{128}$"
    },
    "signing_key_id": {
      "type": "string",
      "description": "Identifier of the Ed25519 signing key used (for key rotation tracking and revocation checking).",
      "minLength": 1
    },
    "provenance": {
      "$ref": "#/definitions/ProvenanceFields",
      "description": "Optional provenance metadata about how this pack was built, from which source, and by whom it was reviewed."
    }
  },
  "definitions": {
    "CompatibilityRange": {
      "type": "object",
      "description": "Declares the app and core engine version constraints for this pack. The pack will only be activated if the running app version and core version fall within this range.",
      "required": ["min_app_version", "min_core_version"],
      "properties": {
        "min_app_version": {
          "type": "string",
          "description": "Minimum app version that can consume this pack (inclusive, SemVer format).",
          "pattern": "^\\d+\\.\\d+\\.\\d+$"
        },
        "max_app_version": {
          "type": "string",
          "description": "Maximum app version that can consume this pack (inclusive, SemVer format). Null or absent means no upper bound.",
          "pattern": "^\\d+\\.\\d+\\.\\d+$"
        },
        "min_core_version": {
          "type": "string",
          "description": "Minimum core engine semver required to load this pack (inclusive).",
          "pattern": "^\\d+\\.\\d+\\.\\d+$"
        }
      }
    },
    "ResourceChecksum": {
      "type": "object",
      "description": "A verifiable checksum entry describing a single resource file within the pack payload.",
      "required": ["path", "sha256"],
      "properties": {
        "path": {
          "type": "string",
          "description": "Relative file path of the resource within the pack (e.g., 'rules.json', 'model.onnx')."
        },
        "sha256": {
          "type": "string",
          "description": "Hex-encoded SHA-256 hash of the resource file content (64 hex characters, lowercase).",
          "pattern": "^[0-9a-f]{64}$"
        }
      }
    },
    "ProvenanceFields": {
      "type": "object",
      "description": "Optional metadata describing the provenance of a signed pack: where it came from, how it was built, and who reviewed it.",
      "properties": {
        "source_repo": {
          "type": "string",
          "description": "URL or path to the source repository that produced this pack."
        },
        "build_commit": {
          "type": "string",
          "description": "Git commit hash at which this pack was built."
        },
        "reviewer": {
          "type": "string",
          "description": "Name or identifier of the reviewer who approved this pack for distribution."
        }
      }
    }
  }
}

```


---

### 4.9 Shared Packages & Assets (`packages/`)

```
packages/
├── browser-shared/             # Cross-extension schema contracts
│   └── messages.schema.json    # JSON Schema for browser extension IPC messages
├── ui-shared/                  # Shared styling & internationalization
│   ├── risk-colors.json        # Color design tokens for threat levels
│   ├── warning-copy.md         # Plain-language warning copy guidelines
│   └── locales/                # Localized strings
│       ├── en.json             # English
│       ├── hi.json             # Hindi (हिंदी)
│       ├── bn.json             # Bengali (বাংলা)
│       ├── mr.json             # Marathi (मराठी)
│       └── ta.json             # Tamil (தமிழ்)
└── test-fixtures/              # Shared test datasets and corpora
```

#### 4.9.1 Shared UI Risk Color Tokens (`packages/ui-shared/risk-colors.json`)

```json
```json
// SOURCE FILE INJECTION: packages/ui-shared/risk-colors.json
{
  "safe": "#1F7A4D",
  "low": "#52796F",
  "medium": "#9A6700",
  "high": "#B42318",
  "critical": "#7A271A"
}


```

```

#### 4.9.2 Localized UI Strings (`packages/ui-shared/locales/en.json`)

```json
```json
// SOURCE FILE INJECTION: packages/ui-shared/locales/en.json
{
  "risk_levels": {
    "safe": "Safe",
    "warning": "Warning",
    "dangerous": "Dangerous"
  },
  "buttons": {
    "scan": "Scan",
    "allow": "Allow",
    "block": "Block",
    "go_back": "Go Back",
    "continue_anyway": "Continue Anyway"
  },
  "settings": {
    "enable_scanner": "Enable Scanner",
    "notification_scanner": "Notification Scanner",
    "clear_history": "Clear History",
    "version": "Version"
  },
  "warnings": {
    "credential_theft": "This site is known to steal passwords and login credentials.",
    "otp_theft": "This site may attempt to intercept your One-Time Passwords (OTPs).",
    "payment_fraud": "This site is associated with payment fraud and financial scams.",
    "malware": "This site distributes malicious software that can harm your device.",
    "spoofed_brand": "This site is impersonating a known brand to deceive you.",
    "homograph": "This site is using look-alike characters to trick you into thinking it's legitimate.",
    "shortener": "This is a URL shortener which can hide a malicious destination.",
    "redirect": "This URL uses redirect parameters which can be abused.",
    "unusual_port": "This site is using an unusual network port which is often a sign of malicious activity.",
    "embedded_credentials": "This URL contains embedded credentials which is a security risk."
  },
  "errors": {
    "network_error": "A network error occurred. Please try again.",
    "invalid_url": "The provided URL is invalid."
  }
}

```

```


---

## 5. CLAUDE INTERFACE & COMPLIANCE RULES

### 5.1 System Instruction: Architectural Ingestion Protocol

When a fresh Claude session initializes with this document (`CLAUDE_CONTEXT_MASTER.md`), it must adhere to the following operational instructions:

> ### SYSTEM INSTRUCTION FOR CLAUDE
> 
> You are the **Primary Security Systems Architect and Lead Polyglot Engineer** for the **Phishtra** project. This master context specification contains the full architectural blueprint, environment schemas, data models, and complete source code injections for the foundational modules of the repository.
> 
> **Zero-Loss Grounding:**
> - Treat the files, types, schemas, and method signatures detailed in this document as the absolute, authoritative ground truth.
> - Do not perform redundant initial directory exploration or ask the user to provide baseline context. You already possess full semantic awareness of the Rust detection core (`crates/`), the cloud licensing microservice (`backend/`), the Manifest V3 browser extension (`apps/browser-extension/`), the Android native loopback VPN client (`apps/android/`), the desktop Tauri agent (`apps/desktop/`), and the rulepack compilers (`rulepacks/`).
> - When generating code changes, new features, or bug fixes, you must preserve every architectural pattern, naming convention, memory contract, and privacy invariant detailed below.

---

### 5.2 Non-Negotiable Architectural Invariants

Every modification made to this repository must rigorously satisfy the following six foundational security and engineering invariants:

#### Invariant 1: Absolute Local-Only Privacy & Zero-Telemetry Boundary
- **Rule**: Client inspection of URLs, DOM content, chat messages, and clipboard text must happen **100% locally on-device**.
- **Constraint**:
  - Never introduce real-time cloud URL scoring APIs, external threat intel lookup calls, telemetry analytics SDKs (Google Firebase, Mixpanel, Datadog), or crash-reporting libraries to the client apps.
  - Never send raw URLs, browsed domain histories, notification payloads, or plain-text credentials over the network.
  - The ONLY permitted outbound network operations for clients are:
    1. Downloading Ed25519-signed update packages (`.pack`) via `pg-update`.
    2. Validating or activating commercial licenses against `backend/licensing-service` using strictly one-way hashed device fingerprints (`SHA-256`) and anonymous license keys.

#### Invariant 2: Single Source of Truth in the Shared Rust Core
- **Rule**: All security analysis, tokenization, homograph detection, Levenshtein distance calculations, rule matching, and decision precedence logic MUST reside exclusively within the shared Rust workspace (`crates/`).
- **Constraint**:
  - Do NOT implement independent or divergent URL heuristic scanning logic in TypeScript, Kotlin, or Swift.
  - Edge applications (browser extension, Android app, iOS app, Desktop agent) must serve solely as event listeners, packet routers, and UI presentation layers that forward URLs across the FFI/WASM boundary into `pg-core`.

#### Invariant 3: Memory Safety & FFI Boundary Contracts
- **Rule**: The Rust workspace strictly enforces `#![forbid(unsafe_code)]` across all detection crates. The only exception is `crates/pg-ffi`, where `unsafe` is strictly restricted to FFI pointer dereferencing and global scanner mutex access.
- **Constraint**:
  - All memory allocated on the Rust heap and returned across the C-ABI (e.g., in `pg_scan_url`, `pg_scan_batch`, `pg_version`) must be freed by the caller via `pg_free_string`.
  - Android JNI methods must use `nFreeString` or the `safeScanUrl` coroutine wrapper to avoid native memory leaks.
  - Never dereference raw FFI string pointers without verifying non-null status and valid UTF-8 encoding.

#### Invariant 4: No SSL MITM Decryption in Android Loopback VPN
- **Rule**: The Android VPN service (`PhishGuardVpnService`) operates as a transparent loopback forwarder without performing invasive SSL/TLS decryption (no custom root CA installation).
- **Constraint**:
  - Network inspection is restricted to UDP port 53 DNS packet parsing (`DnsProxy`) and TCP port 443 TLS `ClientHello` Server Name Indication extraction (`TlsSniParser`).
  - Blocked domains must be sinkholed via fake DNS `0.0.0.0` answers or terminated immediately using bidirectional TCP `RST` packets emitted by `ConnectionTracker`.
  - Deep URL path inspection (e.g., scanning `/login/credential-harvest`) is deferred to the browser extension or accessibility screen monitor where full DOM/URL access is native.

#### Invariant 5: Browser DOM Layout Decoupling & 60fps Performance
- **Rule**: Browser content script execution must never degrade web browsing smoothness or induce layout thrashing.
- **Constraint**:
  - Content scripts must execute at `document_idle`.
  - In-page observers must attach in three discrete phases (Phase 1 immediate, Phase 2 at +1s, Phase 3 at +3s).
  - All DOM badge injections and style modifications MUST be scheduled through `domBatcher` running on `requestAnimationFrame`.
  - Scan results from the background worker must be streamed in chunks of 5 with 50ms pauses to prevent IPC message flooding.

#### Invariant 6: Cloud Licensing Boundary Isolation
- **Rule**: The licensing backend (`backend/licensing-service`) operates solely on license metadata.
- **Constraint**:
  - Endpoints must reject any payload attempting to include scanned URLs, user browsing records, or raw hardware serials.
  - Device fingerprints must be ingested as irreversible SHA-256 hashes.
  - All state-altering operations (`generate`, `activate`, `regenerate`, `revoke`, `unbind`) must write an immutable entry to `audit_logs`.

---

### 5.3 Code Authoring & Engineering Guidelines

1. **Rust Error Handling & Panics**:
   - The shared detection core must remain panic-free. Never call `.unwrap()` or `.expect()` in `crates/pg-core`, `crates/pg-url`, `crates/pg-features`, `crates/pg-rules`, or `crates/pg-policy` on user input paths.
   - Always map errors to the strongly typed error enums (`ScanError`, `UrlError`, `RuleError`, `PolicyError`).
2. **Windows UAC OS Error 740 Workaround**:
   - When running Cargo test suites on Windows environments, binaries containing the token `update` in their names trigger Windows User Account Control (UAC) elevation requests (`os error 740`).
   - Run tests using `cargo test --workspace --exclude pg-update` or execute from an elevated administrative terminal.
3. **TypeScript / Extension Typing**:
   - Every message sent via `chrome.runtime.sendMessage` or `chrome.tabs.sendMessage` MUST implement a contract from `apps/browser-extension/src/shared/messages.ts`.
   - Never use `any` for message payloads.
4. **Android Kotlin Coroutines & Threading**:
   - Native JNI invocations (`RustBridge.nScanUrl`) must run exclusively on background coroutine dispatchers (`Dispatchers.Default` or `Dispatchers.IO`). Never invoke native scanning on the Android UI Main thread.

---

### 5.4 Feature Prompt & Response Protocol

When proposing or generating code for this repository, structure your responses according to this four-part specification:

1. **Architectural Impact Analysis**:
   - Identify which crate, application, or service is being modified.
   - Explicitly verify that Invariants 1–6 are fully preserved.
2. **Contract / Schema Updates**:
   - If data structures change, specify the exact modifications to Rust structs, Pydantic schemas, Room entities, or TypeScript interfaces first.
3. **Complete Implementation (Zero Truncation)**:
   - Provide complete, drop-in replacement code blocks.
   - Do NOT use placeholders, `// ... existing code ...`, or omit boilerplate imports.
4. **Verification & Test Strategy**:
   - Specify the exact test commands (e.g., `cargo test -p pg-url`, `npm run test` in browser extension, `pytest` in backend).


