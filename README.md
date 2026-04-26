# PhishGuard AI

PhishGuard AI is a standalone, offline-first anti-phishing product for individual users.

The active planning documents live in [docs](docs/README.md).

## Current Sprint

Sprint 0 creates the solution shell, documentation home, placeholder crates, app folders, rule/model folders, CI area, and test fixture structure.

## Product Constraint

Client builds must not rely on external URL-scoring APIs, cloud scanning, telemetry SDKs, remote analytics, or user accounts. The only planned network dependency is signed product, rule, policy, model, and localization updates.

## Solution Areas

| Folder | Purpose |
|---|---|
| `apps/` | Platform applications and extensions. |
| `crates/` | Shared Rust core crates. |
| `packages/` | Shared TypeScript/UI/test helper packages. |
| `rulepacks/` | Local rule pack schemas, compiler, and samples. |
| `models/` | Offline model training/export/evaluation workspace. |
| `test-fixtures/` | Shared fixtures for tests and regression checks. |
| `docs/` | Source-of-truth product, architecture, and implementation documents. |
| `ci/` | Continuous integration scripts and configuration. |

## Developer Setup

### Prerequisites

- **Rust toolchain** (stable): Install from [rustup.rs](https://rustup.rs/).
  The workspace uses the channel specified in `rust-toolchain.toml`.
- **Node.js** (18+): Required only if browser extension tooling is selected.
- **PowerShell 5.1+**: CI scripts in `ci/scripts/` target Windows PowerShell.

### Quick Start

```sh
# Clone the repository
git clone <repo-url>
cd phishguard

# Verify Rust toolchain
rustup show

# Build all workspace crates
cargo build --workspace

# Run all workspace tests
cargo test --workspace

# Verify formatting and linting
cargo fmt --all -- --check
cargo clippy --workspace -- -D warnings
```

### CI Scripts

The `ci/scripts/` directory contains PowerShell scripts for local verification:

```powershell
# Check for telemetry/analytics dependencies
.\ci\scripts\check-no-telemetry-deps.ps1

# Check for blocked/GPL licenses
.\ci\scripts\check-licenses.ps1

# Check for network/external scanner markers in app/core code
.\ci\scripts\check-no-network-scanner.ps1

# Run core Rust tests
.\ci\scripts\run-core-tests.ps1
```

### Platform App Development

Each platform app has its own setup requirements:

| Platform | Requirements | Status |
|---|---|---|
| Browser Extension | See `apps/browser-extension/TOOLING_DECISION.md` | Sprint 7+ |
| Android | Android Studio, Android SDK, Rust NDK targets | Sprint 11+ |
| iOS | Xcode, Rust iOS targets | Sprint 18+ |
| Desktop | Tauri prerequisites (Windows SDK, WebView2) | Sprint 15+ |
