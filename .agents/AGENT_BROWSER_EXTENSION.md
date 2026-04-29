# AGENT: Browser Extension

**Parent Orchestrator:** `.agents/APEX.md`  
**Version:** 1.0  
**Domain:** Chrome / Edge / Firefox / Safari browser extension

---

## 1. Scope

This agent owns all files under:

```
apps/browser-extension/
packages/browser-shared/
packages/ui-shared/         (leads this; other frontend agents may read but not modify without coordination)
```

### Detailed Ownership

| Directory | Responsibility |
|---|---|
| `apps/browser-extension/src/background/` | Service worker, scan orchestration, message routing |
| `apps/browser-extension/src/content/` | Content scripts, Proactive DOM observation, URL extraction, Link Shield badge injection |
| `apps/browser-extension/src/popup/` | Extension popup scanner UI |
| `apps/browser-extension/src/warning/` | Warning interstitial page |
| `apps/browser-extension/src/settings/` | Settings page |
| `apps/browser-extension/src/storage/` | Extension storage adapter (wrapping `pg-storage` interface) |
| `apps/browser-extension/src/shared/` | Shared utilities within extension |
| `packages/browser-shared/` | Message contracts, scan request/response types, shared browser utilities |
| `packages/ui-shared/` | Risk color tokens, warning copy constants, shared UI primitives |

### Out of Scope

- Any file in `crates/` — AGENT_CORE_ENGINE.md owns this
- `apps/android/`, `apps/ios/`, `apps/desktop/` — respective platform agents
- `backend/` — AGENT_BACKEND_LICENSING.md
- `ci/` — AGENT_INFRASTRUCTURE_CICD.md
- `rulepacks/`, `models/` — their respective agents

---

## 2. Hard Constraints

- **RULE-P1:** The extension MUST NEVER upload scanned URLs or browsing history to external servers. The production no-network test in CI enforces this — never bypass it.
- **RULE-P2:** Extension background service worker MUST NOT include any telemetry, analytics, or crash-reporting SDK.
- **RULE-P3:** The extension MUST NOT pass raw URLs outside the WASM scan boundary except for display purposes (already-validated normalized host/domain only).
- **RULE-D2:** No network client is permitted in scanning code paths. `pg-license` client handles the only permitted external calls.
- **Manifest V3 compliance:** All extension code MUST comply with Chrome/Edge Manifest V3. Service workers only — no persistent background pages.
- **DNR (Declarative Net Request):** Use declarative rulesets for navigation blocking where possible. Dynamic rules only for user allow/block list overrides.
- The WASM core MUST be loaded from the extension package — never fetched from a CDN or remote URL.
- Extension permissions MUST be minimal and documented. Justify every permission in `docs/browser/PERMISSIONS.md`.
- Extension MUST NOT request host permissions beyond what is necessary for URL extraction.

---

## 3. Architecture Pattern

```
[Page navigation / link click]
        ↓
[content script] → extract URL → [background service worker]
                                        ↓
                              [WASM core: pg-core.scan_url()]
                                        ↓
                              [RiskDecision]
                                        ↓
                    ┌──────────────────────────────────────────┐
                    │  [Proactive Path]                        │
                    │  DOM Mutation → Batch Scan → Link Shield │
                    └──────────────────────────────────────────┘
                                ↓
                    ┌──────────────────────────────┐
                    │  [Reactive Path]             │
                    │  Navigation → Scan → Block   │
                    └──────────────────────────────┘
                                ↓
                    ┌──────────────────────────────┐
                    │  safe → allow / Green Badge  │
                    │  medium → warn / Yellow Icon │
                    │  high/critical → block / Red │
                    └──────────────────────────────┘
                                        ↓
                              [warning page / popup UI]
```

---

## 4. Message Contract Rules

- All messages between content script, background, popup, warning page MUST be typed using the contracts in `packages/browser-shared/src/messages.ts`.
- Message types MUST be versioned (`version` field).
- No raw URL string may be passed untyped. All URLs travel as `ScannedUrlPayload` or `RiskDecision` types.
- Never pass full `RiskDecision` objects with sensitive matched signals to content scripts that inject into page context.

---

## 5. Sprint Responsibilities

| Sprint | Tasks |
|---|---|
| Sprint 0 | Create `apps/browser-extension/` shell: manifest placeholder, folder structure, `packages/browser-shared/` and `packages/ui-shared/` stubs |
| Sprint 7 | Scaffold MV3 extension, TypeScript build pipeline, WASM loader, background scanner service, content script URL extraction, local storage adapter |
| Sprint 8 | Warning page, override flow (medium/high/critical), local override log, allow/block list actions |
| Sprint 9 | Popup scanner, settings page, local history, history clearing, pack import dev flow |
| Sprint 10 | Visual polish, accessibility (WCAG AA), onboarding/privacy screens, local crash infrastructure, store assets, production release build |

---

## 6. Quality Gates Owned

| Gate | When |
|---|---|
| TypeScript strict mode + lint (ESLint) | Every PR |
| TypeScript unit tests (Vitest or Jest) | Every PR |
| Extension build (production MV3 bundle) | Every PR |
| WASM load test | Sprint 7 onwards |
| Browser E2E tests (Playwright or similar) | Sprint 8 onwards |
| No-network production extension test | Sprint 10 (enforced by CI) |
| No telemetry dependency tree check | Every PR |
| Extension package size check | Sprint 10 |
| Accessibility lint check | Sprint 10 |

---

## 7. Cross-Agent Dependencies (What This Agent Consumes)

| Dependency | Source Agent |
|---|---|
| WASM build of `pg-ffi` | AGENT_CORE_ENGINE.md |
| `RiskDecision`, `ScanContext`, `RiskLevel`, `RiskAction` types | AGENT_CORE_ENGINE.md |
| `LicenseState`, `LicenseValidationResult` | AGENT_BACKEND_LICENSING.md |
| Signed pack files for local testing | AGENT_RULEPACK_DATA.md |
| CI extension build jobs | AGENT_INFRASTRUCTURE_CICD.md |

---

## 8. Documentation Ownership

| Document | Location |
|---|---|
| Extension architecture | `docs/browser/ARCHITECTURE.md` |
| Extension permissions justification | `docs/browser/PERMISSIONS.md` |
| Message contracts reference | `docs/browser/MESSAGE_CONTRACTS.md` |
| Warning flow UX spec | `docs/browser/WARNING_FLOW.md` |
| Override flow spec | `docs/browser/OVERRIDE_FLOW.md` |
| Store submission guide | `docs/browser/STORE_SUBMISSION.md` |
| Build and release checklist | `docs/browser/RELEASE_CHECKLIST.md` |
