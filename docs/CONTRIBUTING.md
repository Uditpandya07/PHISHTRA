# Contributing to Phishtra

Thank you for your interest in contributing to Phishtra! We welcome contributions from security researchers, Rust developers, Android engineers, and web UI designers.

---

## 🔒 Code of Conduct & Privacy First Policy

All contributors must adhere to Phishtra's core privacy engineering rule:
- **No Remote Telemetry or API Leakage**: Never introduce code that transmits URLs, IP addresses, DOM elements, or user identifiers to third-party endpoints.
- **Strict Memory Safety**: Avoid `unsafe` Rust blocks unless required for JNI boundary interoperability.

---

## 🛠️ Development Workflow

1. **Fork & Branch**: Create a feature branch off `main`:
   ```bash
   git checkout -b feat/your-feature-name
   ```
2. **Coding Standards**:
   - **Rust**: Format with `cargo fmt` and ensure clean `cargo clippy --all-targets`.
   - **TypeScript / React**: Lint with `npm run lint` in the relevant app folder.
   - **Kotlin**: Adhere to Android Kotlin style guidelines and Jetpack Compose patterns.
3. **Commit Convention**:
   Use Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `ci:`).
4. **Testing Requirements**:
   All new features must include unit or integration tests verifying behavior.

---

## 🧪 Verification Commands

```powershell
# Verify Rust core workspace
cargo test --workspace

# Verify Web Dashboard
cd apps/web-dashboard
npm run lint
npm run build

# Verify Browser Extension
cd apps/browser-extension
npm test
```
