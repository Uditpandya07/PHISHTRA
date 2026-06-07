# PhishGuard AI

PhishGuard AI is a standalone, offline-first, client-side anti-phishing product designed for individual users. It operates completely locally to protect user privacy and avoid latency, running real-time heuristic scanning directly in the browser extension and mobile applications using a shared, high-performance Rust core.

The active planning documents live in [docs](docs/README.md).

---

## Current Status & Stage of Work

The project has advanced from initial architecture shells to a fully functioning multi-platform anti-phishing suite:
- **Rust Core Engines (`pg-core`, `pg-features`, `pg-storage`)**: Complete local heuristic engines, including AST structure analysis, DOM layout metrics, Shannon entropy calculations, TF-IDF brand matching, perceptual screenshot hashing (vision), TLS configuration checking, IDN homograph decoding, and a reputation ledger graph.
- **Browser Extension (`apps/browser-extension`)**: A modern browser extension utilizing a WebAssembly (WASM) build pipeline to run the Rust heuristic engine in the background service worker, with content script overlays to block threats, and a rich, interactive React/TypeScript control panel.
- **Android App (`apps/android`)**: A Native Android application featuring a local VPN packet-filter loop, active threat scanning, dynamic Canvas-based live waveform charts, threat gauges, and detailed traffic screens.

---

## Product Constraints

To guarantee ultimate privacy and zero external dependency:
- **No Cloud APIs**: All scans run locally (no API-based URL lookups).
- **No Telemetry**: Absolutely no usage trackers, metrics SDKs, or cloud analytics.
*   **No Accounts Required**: Zero signup or personal data collection.
*   **Signed Update Bundles**: The only allowed network access is for downloading cryptographically signed rule packs and model updates.

---

## Directory Structure

| Path | Component / Layer | Status |
|---|---|---|
| `crates/pg-features/` | Heuristic feature extraction engine (AST, DOM, TF-IDF, pHash, TLS, Homograph) | **Complete & Tested** |
| `crates/pg-core/` | Core scanner pipeline, Reputational Ledger, and JS Sandboxed Detonation | **Complete & Tested** |
| `crates/pg-storage/` | SQLite-based local schema models and history storage | **Complete & Tested** |
| `apps/browser-extension/` | Browser extension (ESBuild bundle + WASM runner, active overlays, popup interface) | **Complete & Tested** |
| `apps/android/` | Android App (Kotlin, Compose, Custom gauges, live traffic graphs, VPN stats screen) | **Complete & Tested** |
| `docs/` | Architecture decision records, specifications, and dev plans | **Active** |
| `ci/` | Telemetry checkers, GPL license checkers, and automated test runners | **Active** |

---

## Setup & Development

### Prerequisites

1.  **Rust Toolchain (Stable)**: Install via [rustup.rs](https://rustup.rs/). Uses workspace channel in `rust-toolchain.toml`.
2.  **Node.js (18+) & npm**: Required for compiling the browser extension.
3.  **wasm-pack**: Required to build the Rust modules into WebAssembly for the browser extension.
4.  **Android SDK & NDK**: Required for building and testing the Android mobile app.

### Quick Start: Rust Core

To build and run tests for the core workspace crates:

```bash
# Verify Rust installation
rustup show

# Build the entire workspace
cargo build --workspace

# Run all unit and snapshot tests
cargo test --workspace
```

### Quick Start: Browser Extension

The browser extension bundles the Rust engine compiled as WASM:

```bash
cd apps/browser-extension

# Install JavaScript dependencies
npm install

# Build the WebAssembly core and bundle the extension
npm run build:wasm
npm run build

# Run unit tests and verification suites
npm run test
```

### Quick Start: Android App

Open the `apps/android` directory in **Android Studio** to build and deploy. Ensure you have the Rust toolchain target configured for Android if building the shared NDK library:
```bash
rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
```

---

## Development Verification Scripts

The `ci/scripts/` directory contains PowerShell scripts to verify repository compliance locally:

```powershell
# Verify no forbidden dependency contains telemetry or cloud loggers
.\ci\scripts\check-no-telemetry-deps.ps1

# Audit crate and package licenses for copyleft/GPL issues
.\ci\scripts\check-licenses.ps1

# Scan source code for cloud/network scanner indicators
.\ci\scripts\check-no-network-scanner.ps1

# Run the complete test suite
.\ci\scripts\run-core-tests.ps1
```
