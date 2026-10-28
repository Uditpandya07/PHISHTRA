# scripts/generator/section5_compliance.py
"""Section 5: Claude Interface & Compliance Rules."""

def generate_section5() -> str:
    return """---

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
"""

