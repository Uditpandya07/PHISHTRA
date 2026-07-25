# Phishtra Project Context & Persistent Memory

**Date:** June 23, 2026  
**Status:** Recovered and Reconstructed Context  
**Target Audience:** Future AI Development Agents & Pair Programmers  

---

## 1. Executive Summary

Phishtra (also referenced as **Phishtra** in the public pages showcase) is an offline-first, privacy-preserving anti-phishing protection system for consumers. It is designed to inspect and identify malicious, spoofed, or suspicious URLs locally on the user's device. 

Unlike traditional security solutions, Phishtra enforces a **strict local privacy boundary**: it does not perform real-time cloud URL scoring, remote threat intelligence API lookups, or user activity tracking. All lexical analysis, rule matching, brand impersonation checks, and machine learning inference run on-device. The only remote network dependency is a signed update channel for downloading verified rule packs, classification policies, classical ML models, and localization templates, alongside a separate cloud licensing backend.

The system is architected around a **Shared Rust Detection Core** compiled to WebAssembly for browser extensions and linked through JNI/FFI for mobile and desktop applications.

---

## 2. Product Vision & Strategy

### Problem Statement
Phishing and social engineering attacks are increasingly multi-channel, arriving through SMS, WhatsApp, Telegram notifications, emails, payment interfaces (UPI), QR codes, and clipboard pastes. Existing protections are often fragmented, rely heavily on privacy-invasive cloud lookups, or provide opaque warning labels that users ignore.

### Target Users
- **Everyday individual consumers:** Vulnerable to urgency/authority-based scam pages.
- **Mobile-first/mobile-only users:** Users receiving link scams through SMS, WhatsApp, and banking/payment contexts.
- **Older or less technical users:** Require simple, clear, explainable warnings that articulate *why* a link is dangerous.
- **Privacy-sensitive users:** Reject tools that upload full browsing histories or read chat payloads.

### Positioning & Differentiators
1. **Local-First Verification:** Zero URL leakage.
2. **Explainable Warning UX:** Plain-language notifications detailing the threat (e.g., credential spoofing, card fraud).
3. **Cross-Platform Ecosystem:** Unified protection across Chrome/Edge, Android, iOS, and Windows.
4. **Regional Specialization:** Special focus on regional fraud templates (specifically India-first banks, government utilities, UPI scams).
5. **No Telemetry / Telemetry SDKs:** No remote crash reporting, analytics, or Google Firebase in production client builds.

---

## 3. System Architecture & Component Mapping

The product uses a shared-core model to reduce duplication of critical security logic while implementing native edges for performance and system integration.

```mermaid
graph TD
    UpdateChannel[Signed Update Channel] --> |Signed Rule/Model Packs| pg-update
    
    subgraph Platform Apps (apps/)
        BrowserExt[Browser Extension MV3] -->|WASM| pg-ffi
        AndroidApp[Android Kotlin/Compose App] -->|JNI / Rust FFI| pg-ffi
        IosApp[iOS Swift/SwiftUI App] -->|Rust FFI| pg-ffi
        DesktopApp[Desktop Tauri/Rust App] -->|Rust FFI / Native| pg-ffi
    end
    
    subgraph Shared Rust Core (crates/)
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
    end
    
    subgraph Backend / Cloud
        LicensePortal[Licensing Web Portal] --> LicensingService
        LicensingService[FastAPI Licensing Service] <-->|Validate/Activate Keys| pg-license
    end
    
    subgraph Data & Rules
        pg-storage <--> SQLite[(Local SQLite / IndexedDB)]
    end
```

### Directory Structure & Crate Inventory

```text
phishtra/
  apps/
    browser-extension/       # Chrome/Edge Manifest V3 extension (TypeScript, Vite/esbuild)
    android/                 # Android Native app (Kotlin + Jetpack Compose)
    ios/                     # iOS App Shell (Swift/SwiftUI stub)
    desktop/                 # Desktop tray app shell (Tauri + React/TS)
    web-dashboard/           # Basic marketing/dashboard scaffold
  backend/
    licensing-service/       # Cloud licensing backend (FastAPI, Python 3.13, PostgreSQL/SQLite)
  crates/
    pg-core/                 # High-level scan orchestrator and entry APIs
    pg-url/                  # URL parsing, canonicalization, percent decoding, eTLD+1
    pg-features/             # Structural and lexical URL feature extraction
    pg-rules/                # Compiled binary ruleset builder, matcher, complexity guards
    pg-model/                # Offline ML model loader and inference adapter (classical GBDT)
    pg-policy/               # Multi-input policy thresholds, action precedence engine
    pg-explain/              # Plain-language explanation templates and redaction
    pg-update/               # Signed update verification (Ed25519), staging, rollback
    pg-storage/              # Local storage interface models, settings, memory cache
    pg-ffi/                  # WebAssembly and C-ABI wrapper exports
    pg-license/              # Client-side hardware fingerprinter, cache, trial validator
  rulepacks/
    compiler/                # Rules compiler, fixture builders, dev key generator
    samples/                 # Base JSON rules for test compilation
    schemas/                 # JSON Schemas for rulesets and update manifests
  models/
    eval/                    # ML Model evaluation datasets
    export/                  # Export scripts for classical models
  test-fixtures/             # Domain-specific JSONL datasets for offline verification
```

---

## 4. Services & Framework Details

### 1. Shared Rust Core
- **pg-url:** Normalizes URL schemes, ports, converts Unicode domains to punycode (`idna` crate), strips tracker parameters, and isolates query redirection redirects (e.g., `?target=`).
- **pg-features:** Generates structural signals (subdomain count, digit ratio, token arrays, confusables script, etc.).
- **pg-rules:** Matches against exact/suffix domains, URL hashes, and brand indicators. It includes a complexity guard to prevent regular expression backtracking panics.
- **pg-policy:** Resolves scan precedence: 
  1. User Blocklist (highest priority).
  2. User Allowlist (unless a critical malware rule overrides it).
  3. Critical Signed Blocklist.
  4. Brand Impersonation.
  5. Machine Learning Thresholds.
  6. Context Signals.
- **pg-update:** Validates packages signed via Ed25519. Keeps previous known-good configurations staged for rollbacks, and validates compatibility constraints.
- **pg-license:** Calculates a local hardware fingerprint, caches trial validation status, and queries the licensing endpoint.

### 2. Browser Extension (Manifest V3)
- Fully optimized content and background scripts.
- **DomScanner:** A consolidated observer coordinator checking viewport elements, scroll actions, and MutationObserver changes once rather than letting independent scripts perform redundant queries.
- **DomBatcher:** Schedules DOM layout mutations via `requestAnimationFrame` to prevent layout thrashing on dynamic pages.
- **StreamedResultAccumulator:** Chunks navigation checks (batches of 10-15) and background processing (chunks of 5 with 50ms intervals) to keep browser frames smooth.
- Supports interstitial blocking page warnings, contexts-menu overrides, local allowlist/blocklists, and settings.

### 3. Android Application (Kotlin, Jetpack Compose, JNI)
- **Scanner Core:** Interfaces with the shared Rust engine via JNI.
- **QR Code Scanner:** Decodes QR targets locally using CameraX and ML Kit Barcode Scanning (offline model).
- **Share Target Scanner:** Receives and extracts URLs shared from other apps.
- **Notification Scanner:** Monitors incoming SMS/chats via `NotificationListenerService` and issues warning notifications for high-risk targets.
- **PhishtraVpnService:** A local loopback VPN implementation.
  - **AuthoritativeForwarder:** Decodes, filters, and forwards TCP/DNS packets.
  - **DnsProxy & DohEndpointBlocker:** Intercepts port 53 traffic, filters domain lookups against rule packs, and blocks DNS-over-HTTPS fallback queries.
  - **TcpStreamReassembler & TlsSniParser:** Reassembles TCP segments to extract SNI server names from TLS client hellos for domain filtering without performing invasive SSL decryption.
  - **OemCompatibility:** Handles battery saver lifecycle edge cases on specific Android OEMs.

### 4. Licensing Backend (Python/FastAPI)
- Exposes async endpoints for:
  - `POST /generate`: Admin keys with product tiers.
  - `POST /activate`: Enforces device binding to SHA-256 hashed fingerprints.
  - `POST /validate`: Returns trial status, expiry countdown, and states.
  - `POST /regenerate`: Key regeneration with rate limits.
  - `POST /revoke`: Invalidation of license keys.
- **Admin Portal UI:** Lightweight HTML/CSS/JS dashboard mounted at `/portal`, supporting search, modal inspection, revocation, and device unbinding.

---

## 5. Development & Implementation Status

| Component | Status | Description / Evidence |
|---|---|---|
| **pg-url** | ✅ Completed | Fully tested (56 unit tests), parses & canonicalizes. |
| **pg-features** | ✅ Completed | Lexical extraction, punycode checking, confusable mapping. |
| **pg-rules** | ✅ Completed | Schema verification, brand matcher, regex complexity checks. |
| **pg-policy** | ✅ Completed | Risk action scoring logic, precedence checks. |
| **pg-explain** | ✅ Completed | Plain-language reason generator, domain redactions. |
| **pg-update** | ✅ Completed | Ed25519 signature checks, stagings, rollbacks. |
| **pg-storage** | ✅ Completed | In-memory and model structures, settings, configuration limits. |
| **pg-ffi** | ✅ Completed | WASM and JNI bridge bindings. |
| **pg-license** | ✅ Completed | Hashed device fingerprinter, validation client, trial tracker. |
| **Browser Extension** | ✅ Completed | Fully optimized (Sprints 1–4 complete), 12 priorities verified. 895 tests passing. |
| **Android Core VPN** | ✅ Completed | TCP/DNS forwarders, TLS SNI parser, split-tunneling, 18 regression suites passing. |
| **Licensing Backend** | ✅ Completed | FastAPI REST API, 30-day trials, unbinds, portal UI, 32 integration tests passing. |
| **Android UI** | 🟡 Partial | MainActivity, app screens, settings, stats Compose layouts exist but need styling refinements. |
| **Desktop Tray App** | 🟡 Partial | Tauri backend and basic React UI setup exists, but is not fully packaged. |
| **iOS App** | 🔴 Stubbed | Basic Swift classes for Licensing and scan gate views only. |
| **Web Dashboard** | 🟡 Active | Complex Vite/React SPA with 3D elements (Three.js/Fiber) for marketing and dashboard. |

---

## 6. Engineering Decisions & Rationale

### Local-Only Scoring vs Cloud Lookups
- **Trade-off:** Cloud URL checkers offer instant updates on fresh threats but leak user browsing history and notifications.
- **Decision:** Prioritize absolute user privacy. Rely on heuristics, brand impersonation matching, classical ML model thresholds, and frequent offline updates.

### Shared Rust Detection Engine
- **Trade-off:** Compiling Rust to WASM/JNI adds setup friction and JNI boundary allocation costs.
- **Decision:** Accept JNI friction. Single-source-of-truth logic in Rust prevents duplicate implementation bugs across TypeScript (web), Kotlin (Android), Swift (iOS), and Rust (desktop).

### Android loopback VPN without SSL Decryption
- **Trade-off:** Unable to inspect full URL paths (`/login`) at the VPN level; can only see domains (`bank-secure.com`).
- **Decision:** Avoid SSL MITM (installing root certs). Consumer trust is lost if a security app decrypts all HTTPS traffic. Use SNI extraction for system-level blocklisting, and combine with the browser extension for deep URL inspection in browsers.

### Browser Extension DOM Performance Optimizations
- **Problem:** Dynamic websites loaded with links froze when scanning on load due to `querySelectorAll` and MutationObservers executing O(n²) loops.
- **Decision:** Shifted script execution to `document_idle`. Introduced a centralized `DomScanner` to orchestrate DOM traversals, batching writes in `requestAnimationFrame` (`DomBatcher`), and chunking messages to the background script.

---

## 7. Known Problems, Technical Debt & Anomalies

### 1. Windows Crate Test Failure (UAC OS Error 740)
- **Description:** Executing `cargo test` in the workspace root fails on Windows when compiled binaries contain the word `update` in their names (e.g. `pg-update` compiles to `pg_update-*.exe`). The Windows UAC engine intercepts this and forces admin elevation, throwing `os error 740`.
- **Workaround:** Run tests using `cargo test --workspace --exclude pg-update` or execute from an elevated PowerShell administrator prompt.
- **Debt:** Crate should ideally be renamed (e.g. `pg-pack-manager`) to prevent Windows UAC matching.

### 2. Android VPN Lifecycle Compatibility
- **Description:** Background loopback VPN services face aggressive process termination on specialized OEM versions of Android (Samsung, Xiaomi, Oppo). 
- **Debt:** Ongoing validation is needed for `OemCompatibility.kt` to ensure background workers keep connection hooks alive.

---

## 8. Open Questions & Pending Tasks

1. **Brand Impersonation Dictionary Size:** How large can the regional brand allowlist/blocklist grow before it degrades browser WASM instantiation speeds or JNI peak load times?
2. **Auto-Update Mechanism:** Establish a secure, automated binary updater script for the Tauri Desktop tray app on Windows.
3. **iOS Safari Content Blocker Development:** Refine the Safari Content Blocker JSON rules generation pipeline from the shared rule pack formats.
4. **License Web Portal Hardening:** Implement full production authentication (OAuth2 / session tokens) for the portal endpoints; currently, it uses a simplified `X-Admin-Key` header validation check.

---

*This context log serves as the single source of truth for the codebase architecture, design choices, and status as of June 2026.*
