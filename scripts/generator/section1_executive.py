# scripts/generator/section1_executive.py
"""Section 1: Executive Architecture Overview."""

def generate_section1() -> str:
    return """# CLAUDE CONTEXT MASTER SPECIFICATION: PHISHTRA ECOSYSTEM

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
   $$\\text{Raw URL} \\longrightarrow \\text{Parser} \\longrightarrow \\text{Normalizer} \\longrightarrow \\text{Feature Extractor} \\longrightarrow \\text{Rule Matcher} \\longrightarrow \\text{Policy Engine} \\longrightarrow \\text{Explanation Generator}$$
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
"""

