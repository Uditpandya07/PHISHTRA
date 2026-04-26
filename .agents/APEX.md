# APEX — PhishGuard AI Agent Orchestrator

**Version:** 1.0  
**Status:** Active  
**Project:** PhishGuard AI (offline-first anti-phishing product)  
**Scope:** This file is the single source of truth for how all AI coding agents MUST coordinate. Every agent MUST read this file before acting.

---

## 1. Product North Star

PhishGuard AI is an **offline-first** anti-phishing product. It detects malicious URLs locally without sending any user data — scanned URLs, browsing history, notifications, messages — to external servers. The ONLY permitted external network contact from the client side is:

1. The **signed update channel** (app binaries, rule packs, model packs, policy packs, allowlists, blocklists).
2. The **licensing service** (key generation, validation, device binding, key regeneration) — fully separated from all scanning paths.

**No telemetry. No analytics. No cloud scoring. No crash-reporting SDKs. No ad attribution. Ever.**

---

## 2. Repository Structure Contract

```
phishguard/                        (repo root)
├── .agents/                       ← ALL agent instruction files live here
│   ├── APEX.md                    ← THIS FILE — orchestrator
│   ├── AGENT_CORE_ENGINE.md
│   ├── AGENT_BROWSER_EXTENSION.md
│   ├── AGENT_ANDROID.md
│   ├── AGENT_IOS.md
│   ├── AGENT_DESKTOP.md
│   ├── AGENT_BACKEND_LICENSING.md
│   ├── AGENT_AI_ML.md
│   ├── AGENT_INFRASTRUCTURE_CICD.md
│   └── AGENT_RULEPACK_DATA.md
├── apps/
│   ├── browser-extension/         → AGENT_BROWSER_EXTENSION.md owns this
│   ├── android/                   → AGENT_ANDROID.md owns this
│   ├── ios/                       → AGENT_IOS.md owns this
│   └── desktop/                   → AGENT_DESKTOP.md owns this
├── backend/
│   └── licensing-service/         → AGENT_BACKEND_LICENSING.md owns this
├── crates/
│   ├── pg-core/                   → AGENT_CORE_ENGINE.md owns this
│   ├── pg-url/                    → AGENT_CORE_ENGINE.md owns this
│   ├── pg-features/               → AGENT_CORE_ENGINE.md owns this
│   ├── pg-rules/                  → AGENT_CORE_ENGINE.md owns this
│   ├── pg-model/                  → AGENT_AI_ML.md + AGENT_CORE_ENGINE.md (interface)
│   ├── pg-policy/                 → AGENT_CORE_ENGINE.md owns this
│   ├── pg-explain/                → AGENT_CORE_ENGINE.md owns this
│   ├── pg-update/                 → AGENT_CORE_ENGINE.md owns this
│   ├── pg-storage/                → AGENT_CORE_ENGINE.md owns this
│   ├── pg-ffi/                    → AGENT_CORE_ENGINE.md owns this
│   └── pg-license/                → AGENT_BACKEND_LICENSING.md owns this (client crate)
├── packages/
│   ├── ui-shared/                 → All frontend agents may read; AGENT_BROWSER_EXTENSION.md leads
│   ├── browser-shared/            → AGENT_BROWSER_EXTENSION.md owns this
│   └── test-fixtures/             → AGENT_INFRASTRUCTURE_CICD.md + AGENT_RULEPACK_DATA.md
├── rulepacks/                     → AGENT_RULEPACK_DATA.md owns this
├── models/                        → AGENT_AI_ML.md owns this
├── docs/                          → All agents may read; no agent modifies without cross-agent consensus
├── ci/                            → AGENT_INFRASTRUCTURE_CICD.md owns this
└── test-fixtures/                 → AGENT_INFRASTRUCTURE_CICD.md owns this
```

---

## 3. Agent Registry

| Agent File | Domain | Primary Directories |
|---|---|---|
| `AGENT_CORE_ENGINE.md` | Rust detection core (parse, features, rules, policy, explain, update, storage, FFI, WASM) | `crates/` (except pg-license, pg-model internals) |
| `AGENT_BROWSER_EXTENSION.md` | Chrome/Edge/Firefox/Safari extension, content scripts, popup, warning page, settings | `apps/browser-extension/`, `packages/browser-shared/`, `packages/ui-shared/` |
| `AGENT_ANDROID.md` | Android Kotlin/Compose app, JNI, share target, QR, notification scanner | `apps/android/` |
| `AGENT_IOS.md` | iOS SwiftUI app, share extension, Safari extension, SMS filter | `apps/ios/` |
| `AGENT_DESKTOP.md` | Tauri desktop app, tray, native messaging, clipboard, installer | `apps/desktop/` |
| `AGENT_BACKEND_LICENSING.md` | Licensing REST service, admin portal, database, payment integration, `pg-license` crate | `backend/licensing-service/`, `crates/pg-license/` |
| `AGENT_AI_ML.md` | ML model training, ONNX export, evaluation, `pg-model` internal logic | `models/`, `crates/pg-model/` (internals) |
| `AGENT_INFRASTRUCTURE_CICD.md` | CI/CD pipelines, scripts, quality gates, test fixtures, no-telemetry checks | `ci/`, `test-fixtures/`, `.github/` |
| `AGENT_RULEPACK_DATA.md` | Rule pack schema, compiler, data curation, India corpus, signing workflow | `rulepacks/` |

---

## 4. Global Non-Negotiable Rules (All Agents)

Every agent MUST enforce these rules at all times. Violation of any rule is a blocker:

### 4.1 Privacy and No-Network Rules
- **RULE-P1:** Scanner core (`pg-core`, `pg-url`, `pg-features`, `pg-rules`, `pg-policy`, `pg-explain`) MUST NEVER make network calls. The CI no-network privacy test enforces this — never bypass it.
- **RULE-P2:** No scanned URLs, browsing history, notification content, or message content may be transmitted to any external server.
- **RULE-P3:** No external URL-scoring API, telemetry SDK, analytics SDK, ad-attribution SDK, or crash-reporting SDK may be added as a dependency in any scanning or UI code path.
- **RULE-P4:** Diagnostics/crash exports must be user-initiated and must redact raw URLs by default before any export.
- **RULE-P5:** The licensing service MUST NOT receive or store scanned URLs, browsing history, or user message data. Only license metadata (anonymized IDs, device fingerprints, timestamps) is permitted.

### 4.2 Dependency Rules
- **RULE-D1:** All new dependencies MUST pass license scan (no GPL/AGPL in client builds without explicit legal approval) and vulnerability scan before merge.
- **RULE-D2:** HTTP/network client libraries (e.g., `reqwest`) are ONLY permitted in `pg-license` (licensing calls) and update channel code. Never in scanner crates.
- **RULE-D3:** No dependency may be pinned to an insecure version if a patched version exists.

### 4.3 Code Quality Rules
- **RULE-Q1:** Every public API or data format change MUST be documented.
- **RULE-Q2:** Every sprint task MUST have unit tests added or updated.
- **RULE-Q3:** No code merges without CI passing.
- **RULE-Q4:** No production code disables or stubs out license enforcement in release builds.
- **RULE-Q5:** Rust code MUST pass `rustfmt` and `clippy` with no warnings suppressed without justification.

### 4.4 Cross-Boundary Rules
- **RULE-B1:** Agents MUST NOT modify files outside their designated directories without explicit cross-agent coordination documented in the PR.
- **RULE-B2:** Public API contracts between agents (e.g., `pg-core` API consumed by browser extension; `pg-license` API consumed by all platforms) MUST be versioned and backward-compatible within a major version.
- **RULE-B3:** Any agent that changes a shared interface (`RiskDecision`, `ScanContext`, `LicenseState`, pack schema) MUST notify all consuming agents by updating the relevant interface changelog in `docs/`.
- **RULE-B4:** `pg-license` crate MUST NOT be imported by any scanner crate (`pg-core`, `pg-url`, `pg-features`, `pg-rules`, `pg-policy`, `pg-explain`). License enforcement is a platform-layer concern only.

---

## 5. Shared Interface Contracts (Canonical Source of Truth)

The following interfaces are **frozen** between agents once defined. Only the Core Engine agent may propose changes; changes require all consuming agents to acknowledge before merge.

| Interface | Defined In | Consumers |
|---|---|---|
| `RiskDecision` | `crates/pg-core/src/models.rs` | Browser, Android, iOS, Desktop |
| `ScanContext` | `crates/pg-core/src/context.rs` | All platform agents |
| `RiskLevel`, `RiskAction` | `crates/pg-policy/src/decision.rs` | All platform agents |
| `LicenseState`, `LicenseValidationResult` | `crates/pg-license/src/lib.rs` | Browser, Android, iOS, Desktop |
| `ActivationPayload`, `RegeneratePayload` | `crates/pg-license/src/lib.rs` | Browser, Android, iOS, Desktop |
| Pack manifest schema | `rulepacks/schemas/manifest.schema.json` | Core Engine, RulePack agent, CI |
| Rule source schema | `rulepacks/schemas/rules.schema.json` | RulePack agent, Core Engine |
| Extension message contracts | `packages/browser-shared/src/messages.ts` | Browser extension |
| Licensing REST API spec | `backend/licensing-service/api-spec.yaml` | Backend, pg-license, all platforms |

---

## 6. Sprint and Phase Alignment

Agents MUST build in the following order to avoid dependency inversions:

| Phase | Sprints | Lead Agent(s) |
|---|---|---|
| Phase 0: Foundation | Sprint 0 | Infrastructure/CI + Core Engine |
| Phase 1: Core Engine | Sprints 1–6 | Core Engine |
| Phase 1.5: Licensing | Sprints 6.5–6.75 | Backend Licensing + all platform agents (client) |
| Phase 2: Browser MVP | Sprints 7–10 | Browser Extension |
| Phase 3: Android MVP | Sprints 11–14 | Android |
| Phase 4: Desktop | Sprints 15–17 | Desktop |
| Phase 5: iOS MVP | Sprints 18–19 | iOS |
| Phase 6: Hardening | Sprints 20–22 | RulePack Data + AI/ML + All agents |

**Agents MUST NOT begin their phase until the prior phase's exit criteria are met.**

---

## 7. Definition of Done (Global)

No task is complete unless ALL of the following are satisfied:

- [ ] Code merged into `main` through peer review.
- [ ] Unit tests added or updated.
- [ ] CI passes all quality gates.
- [ ] Public APIs and data formats documented.
- [ ] Security/privacy implications reviewed and annotated in PR.
- [ ] Dependency licenses checked.
- [ ] No production code makes external scoring, telemetry, or analytics calls.
- [ ] Performance measured if the task affects hot paths.
- [ ] Cross-boundary interface changes acknowledged by all consuming agents.

---

## 8. Escalation and Conflict Resolution

When agents have scope conflicts:
1. The scope tables in Section 3 are authoritative.
2. If a conflict cannot be resolved from Section 3, the agent proposing the change MUST open a discussion in the PR and tag all affected agents before merging.
3. Changes to `docs/` core documents (`IMPLEMENTATION_PLAN.md`, `TECHNICAL_ARCHITECTURE_DOCUMENT.md`, `BUSINESS_REQUIREMENTS_DOCUMENT.md`) require acknowledgement from the Engineering Lead role before merging.
4. No agent may unilaterally relax a RULE-P (privacy) constraint.

---

## 9. Change Log

| Version | Date | Change |
|---|---|---|
| 1.0 | 2026-04-26 | Initial apex orchestrator created from IMPLEMENTATION_PLAN.md v1.0 |
