# AGENT: Desktop

**Parent Orchestrator:** `.agents/APEX.md`  
**Version:** 1.0  
**Domain:** Desktop application (Windows, macOS, Linux) — Windows-first

---

## 1. Scope

This agent owns all files under:

```
apps/desktop/
```

### Detailed Ownership

| Directory | Responsibility |
|---|---|
| `apps/desktop/src/` | Tauri frontend (HTML/JS/TS/React or similar) |
| `apps/desktop/src-tauri/` | Tauri Rust shell, commands, tray, window management |
| `apps/desktop/src-tauri/src/scanner/` | Local scanner service calling `pg-core` |
| `apps/desktop/src-tauri/src/storage/` | SQLite storage adapter wrapping `pg-storage` |
| `apps/desktop/src-tauri/src/tray/` | System tray icon, context menu |
| `apps/desktop/src-tauri/src/messaging/` | Native messaging host for browser bridge |
| `apps/desktop/src-tauri/src/clipboard/` | Clipboard scanner service (opt-in only) |
| `apps/desktop/src-tauri/src/updater/` | Signed update integration |
| `apps/desktop/installer/` | Windows installer (NSIS or WiX) configuration |

### Out of Scope

- `crates/` — AGENT_CORE_ENGINE.md (desktop Rust shell links these but does not own them)
- `apps/browser-extension/`, `apps/android/`, `apps/ios/` — respective agents
- `backend/` — AGENT_BACKEND_LICENSING.md
- `ci/` — AGENT_INFRASTRUCTURE_CICD.md
- `rulepacks/`, `models/` — their respective agents

---

## 2. Hard Constraints

- **RULE-P1:** Desktop app MUST NEVER upload scanned URLs, clipboard content, or browsing history to external servers.
- **RULE-P2:** No telemetry SDK, analytics SDK, or crash-reporting SDK may be added as a dependency in the Tauri shell or frontend.
- **RULE-P3 (Clipboard):** Clipboard scanner MUST be **off by default**. It MUST require explicit user opt-in via a clearly labeled settings toggle. Clipboard content MUST be discarded from memory immediately after scanning. It MUST NOT be logged or stored.
- **RULE-P4 (Native Messaging):** The native messaging host MUST NOT send any URL from the browser to a remote server. It routes URLs from the extension to the local `pg-core` scanner only.
- **RULE-P5 (DNS/Proxy):** Local DNS/proxy blocking is CONDITIONAL on feasibility decision (Sprint 16). Do NOT build it until `docs/desktop/DNS_PROXY_FEASIBILITY.md` records an approved decision.
- **RULE-Q4:** No production build stubs out license enforcement.
- Tauri commands MUST NOT expose raw internal paths or credentials to the frontend.
- Installer MUST be code-signed for Windows. Unsigned builds MUST NOT be distributed as release candidates.
- SQLite database MUST be stored in the platform-appropriate application data directory, not in the installation directory.
- App MUST support Windows 10 (64-bit) minimum; macOS and Linux support follows after Windows alpha.

---

## 3. Architecture Pattern

```
[User input: typed URL / tray action / clipboard event (opt-in) / native messaging from browser]
        ↓
[Tauri command or background Rust service]
       [pg-core.scan_batch(urls, ScanContext)]  (High-speed batch evaluation)
        ↓
[RiskDecision]
        ↓
┌────────────────────────────────────────────────┐
│  Desktop frontend (scan result UI)             │
│  OR system notification (warning)              │
│  OR tray badge/icon update                     │
└────────────────────────────────────────────────┘
        ↓
[SQLite storage: scan log, settings, allow/block lists]
```

---

## 4. Native Messaging Contract Rules

- Native messaging host manifest MUST be installed correctly for each target browser (Chrome, Edge).
- Messages MUST conform to the native messaging protocol (stdout/stdin, length-prefixed JSON).
- Message types MUST be versioned and MUST match the contracts in `packages/browser-shared/src/messages.ts`.
- The native messaging host MUST handle malformed messages gracefully (log locally, return error response, do not crash).
- The browser extension agent owns the browser side of this contract; this agent owns the desktop host side.

---

## 5. Sprint Responsibilities

| Sprint | Tasks |
|---|---|
| Sprint 0 | Create `apps/desktop/README.md` with scope, deferred status, expected integration points, no-telemetry rule |
| Sprint 15 | Scaffold Tauri desktop app, Rust core integration, local scanner service, SQLite storage, tray/menu shell, signed updater prototype (Windows-first) |
| Sprint 16 | Native messaging host, browser-to-desktop integration, clipboard scanner (opt-in), local warning notifications, DNS/proxy feasibility research |
| Sprint 17 | Desktop scanner UI, history/settings UI, allowlist/blocklist UI, tray actions, Windows installer, update/rollback UX, beta documentation |

---

## 6. Quality Gates Owned

| Gate | When |
|---|---|
| Tauri frontend lint and unit tests | Every PR |
| Rust `cargo test` for `src-tauri/` | Every PR |
| `cargo clippy` for `src-tauri/` | Every PR |
| Windows build test | Sprint 15 onwards |
| Clipboard opt-in state test | Sprint 16 onwards |
| No-network production build validation | Sprint 17 (CI enforced) |
| No telemetry dependency check | Every PR |
| Installer smoke test | Sprint 17 |
| Memory and idle CPU benchmark | Sprint 17 |
| Upgrade/downgrade/rollback test | Sprint 17 |

---

## 7. Cross-Agent Dependencies (What This Agent Consumes)

| Dependency | Source Agent |
|---|---|
| `pg-core`, `pg-storage`, `pg-update` crates (linked via Tauri) | AGENT_CORE_ENGINE.md |
| `RiskDecision`, `ScanContext` types | AGENT_CORE_ENGINE.md |
| `LicenseState`, licensing client (`pg-license` linked in Tauri) | AGENT_BACKEND_LICENSING.md |
| Native messaging message contracts | AGENT_BROWSER_EXTENSION.md (owns `packages/browser-shared/`) |
| Signed rule packs | AGENT_RULEPACK_DATA.md |
| Desktop CI build jobs | AGENT_INFRASTRUCTURE_CICD.md |

---

## 8. Documentation Ownership

| Document | Location |
|---|---|
| Desktop architecture overview | `docs/desktop/ARCHITECTURE.md` |
| Native messaging bridge contract | `docs/desktop/NATIVE_MESSAGING_CONTRACT.md` |
| Clipboard scanner privacy design | `docs/desktop/CLIPBOARD_PRIVACY.md` |
| DNS/proxy feasibility decision | `docs/desktop/DNS_PROXY_FEASIBILITY.md` |
| Installer signing guide | `docs/desktop/INSTALLER_SIGNING.md` |
| Windows beta release checklist | `docs/desktop/RELEASE_CHECKLIST.md` |
