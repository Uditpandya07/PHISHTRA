# Phishtra — Zero-Trust Local Anti-Phishing Ecosystem

[![Build & Verification](https://img.shields.io/badge/Build-Verified-brightgreen.svg)](#) [![Architecture](https://img.shields.io/badge/Architecture-Local--First%20Rust-blue.svg)](#) [![License](https://img.shields.io/badge/License-Proprietary-orange.svg)](#)

Phishtra is an enterprise-grade, local-first anti-phishing protection ecosystem engineered to intercept, analyze, and neutralize web, email, and social engineering threats in real-time. Built around a zero-trust architecture, Phishtra executes all content heuristic scanning, natural language classification, visual brand homograph detection, and URL reputation scoring locally on-device without exposing sensitive user browsing data to external cloud services.

---

## 🏛️ Ecosystem Overview

```
                          ┌─────────────────────────────────────────┐
                          │          Phishtra Local Core            │
                          │        (Rust `pg-core` & FFI)           │
                          └────────────────────┬────────────────────┘
                                               │
             ┌─────────────────────────────────┼─────────────────────────────────┐
             │                                 │                                 │
             ▼                                 ▼                                 ▼
┌─────────────────────────┐       ┌─────────────────────────┐       ┌─────────────────────────┐
│   Browser Extension     │       │       Android App       │       │    Desktop Security     │
│ (Chrome / Edge / Firefox)│       │  (VpnService / JNI Core) │       │ (Native Host / Tray App)│
└────────────┬────────────┘       └────────────┬────────────┘       └────────────┬────────────┘
             │                                 │                                 │
             └─────────────────────────────────┼─────────────────────────────────┘
                                               │
                                               ▼
                                 ┌──────────────────────────┐
                                 │   Executive Dashboard    │
                                 │  (React / Vite Showcase) │
                                 └──────────────────────────┘
```

---

## 🚀 Key Architectural Pillars

1. **Zero-Trust Local Execution**: All tokenization, homograph analysis, Levenshtein distance calculations, and rulepack evaluation occur directly within compiled Rust binaries (`pg-core`) embedded via FFI/WASM.
2. **Sub-Millisecond Threat Interception**: Pre-click URL normalization and DOM mutation batching ensure zero lag during high-speed browsing sessions.
3. **Multi-Platform Protection**:
   - **Browser Extension (Manifest V3)**: Real-time web navigation scanning, dynamic DOM inspection, and shadow DOM warning overlays.
   - **Android Security Client**: Local DNS/VPN filtering pipeline for systemic app-wide phishing protection.
   - **Desktop Agent**: System-level native host integration for OS-wide network shield.
   - **Executive Web Dashboard**: Centralized telemetry visualizer, interactive threat lab, and demo cockpit.
4. **Differential Rulepack Updates**: Cryptographically signed, compressed rulepacks updated out-of-band with automatic rollback protection (`pg-update`).

---

## 📁 Repository Structure

```
Phishtra/
├── apps/
│   ├── android/            # Android Native Client (Kotlin, JNI, VpnService)
│   ├── browser-extension/  # Manifest V3 Browser Extension (TypeScript, React)
│   ├── desktop/            # Desktop Native Host Agent (Electron / Rust)
│   └── web-dashboard/      # Web Dashboard & Public Showcase (React, Vite, Three.js)
├── crates/                 # Core Rust Detection Workspace
│   ├── pg-core/            # Main scan pipeline orchestrator
│   ├── pg-explain/         # Threat reason generator & redaction
│   ├── pg-features/        # Feature extraction (NLP, Phash, DOM, Homograph)
│   ├── pg-ffi/             # JNI & WebAssembly bindings
│   ├── pg-license/         # Enterprise license validation
│   ├── pg-policy/          # Decision precedence & scoring engine
│   ├── pg-rules/           # Compiled rulepack matchers
│   ├── pg-storage/         # Fast local cache & storage adapters
│   ├── pg-update/          # Staging, delta update & rollback engine
│   └── pg-url/             # High-performance URL parsing & IDN normalizer
├── docs/                   # Architectural blueprints & engineering specifications
├── rulepacks/              # Rulepack compilers & distribution scripts
└── test-fixtures/          # Golden corpora, snapshot baselines, and test packs
```

---

## 🛠️ Quick Start & Local Setup

### Web Dashboard & Showcase

```powershell
# Navigate to web dashboard
cd apps/web-dashboard

# Install dependencies
npm install

# Launch local development server
npm run dev
```

Visit `http://localhost:5173` to explore the interactive threat lab, live cockpit mockup, and performance showcase.

### Browser Extension

```powershell
cd apps/browser-extension
npm install
npm run build
```

Load the unpacked extension from `apps/browser-extension/dist` in Chrome via `chrome://extensions`.

### Rust Workspace

```powershell
# Run workspace unit & integration tests
cargo test --workspace

# Run performance benchmarks
cargo bench --workspace
```

> **Note on Evaluation & CI Fixtures:** `crates/pg-core/tests/ci_fixture_gate.rs` is a **regression-only** smoke gate on 200 synthetic first-party URLs, not a detection performance benchmark — **its numbers must never be cited externally**. See `docs/eval/DATA_SOURCES.md` for local/private-CI evaluation against real datasets.

---

## 🛡️ Security & Privacy Boundary

Phishtra enforces strict data minimization:
- **No Remote Telemetry**: Raw URLs, credentials, and DOM content never leave the client device.
- **Local Anonymized Signatures**: Only anonymized, one-way rulepack hit counters are cached locally.
- **Cryptographic Rule Validation**: Rulepacks are validated using ED25519 digital signatures prior to runtime loading.

---

## 📄 License & Attribution

Commercial Proprietary Software. All rights reserved by Phishtra Security Engineering.
