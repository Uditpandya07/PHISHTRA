# AGENT: iOS

**Parent Orchestrator:** `.agents/APEX.md`  
**Version:** 1.0  
**Domain:** iOS mobile application

---

## 1. Scope

This agent owns all files under:

```
apps/ios/
```

### Detailed Ownership

| Directory | Responsibility |
|---|---|
| `apps/ios/PhishGuard/` | Main SwiftUI app target |
| `apps/ios/PhishGuard/Views/` | SwiftUI views: scanner, result/warning, settings, history |
| `apps/ios/PhishGuard/Services/` | Scanner service, pack loading, local storage |
| `apps/ios/PhishGuard/FFI/` | Swift ↔ Rust FFI bridge (C ABI headers) |
| `apps/ios/ShareExtension/` | iOS share extension target |
| `apps/ios/QRScanner/` | QR scanner (AVFoundation) |
| `apps/ios/SafariExtension/` | Safari web extension or content blocker (feasibility-gated) |
| `apps/ios/SMSFilter/` | SMS/MMS filter extension (feasibility-gated) |
| `apps/ios/PhishGuard.xcodeproj/` | Xcode project configuration |

### Out of Scope

- `crates/` — AGENT_CORE_ENGINE.md
- `apps/browser-extension/`, `apps/android/`, `apps/desktop/` — respective agents
- `backend/` — AGENT_BACKEND_LICENSING.md
- `ci/` — AGENT_INFRASTRUCTURE_CICD.md
- `rulepacks/`, `models/` — their respective agents

---

## 2. Hard Constraints

- **RULE-P1:** The iOS app MUST NEVER upload scanned URLs, share extension content, QR results, or SMS content to external servers.
- **RULE-P2:** No analytics SDK, crash-reporting SDK, Firebase, or ad-attribution framework may be added as a Swift Package or CocoaPods dependency.
- **RULE-P3:** SMS filter content MUST be processed entirely on-device by the iOS Message Filter Extension API. No SMS content leaves the device.
- **RULE-P4:** Safari extension/content blocker MUST operate offline. If it cannot operate offline, it MUST NOT be shipped.
- **RULE-P5:** All App Store privacy labels (Privacy Nutrition Labels) MUST accurately reflect what the app does. Overstating offline capabilities or understating data collection is prohibited.
- **RULE-Q4:** No production build stubs out license enforcement.
- **Platform feasibility gate:** Safari web extension and SMS filter inclusion is CONDITIONAL on platform feasibility review (Sprint 18). Do NOT build these features as if approved until the feasibility decision is documented in `docs/ios/PLATFORM_FEASIBILITY.md`.
- FFI bridge MUST use C ABI headers generated from `pg-ffi`. Swift code MUST NOT directly call into Rust memory management functions.
- App groups (shared app container) for extension ↔ main app data sharing: design MUST be reviewed against privacy rules before implementation.
- Minimum iOS version: iOS 16 or as determined by product scope decision.

---

## 3. Architecture Pattern

```
[User input: typed URL / share extension / QR / Safari extension / SMS filter]
        ↓
[Platform layer]
  ├── ManualScannerView (user types/pastes URL)
  ├── ShareExtension    (iOS share sheet)
  ├── QRScannerView     (AVFoundation QR decode → URL)
  ├── SafariExtension   (if approved: page link extraction)
  └── ILMessageFilterExtension (if approved: SMS URL extraction)
        ↓
[Swift ↔ C ABI FFI → pg-core.scan_url(url, ScanContext)]
        ↓
[RiskDecision]
        ↓
[Result/Warning UI]
        ↓
[Local storage: scan decision log (no raw SMS/URL content stored)]
```

---

## 4. FFI Contract Rules

- Swift code MUST use C bridging headers generated from `pg-ffi`. Import via `module.modulemap`.
- Rust-allocated strings MUST be freed using the corresponding Rust deallocation function — never `free()`.
- FFI boundary MUST handle Rust panics: panics MUST be caught and returned as error codes, not propagated as undefined behavior.
- Extension targets MUST link the same static library as the main app — no network-fetched binaries.

---

## 5. Sprint Responsibilities

| Sprint | Tasks |
|---|---|
| Sprint 0 | Create `apps/ios/README.md` with scope, deferred status, expected integration points, no-telemetry rule |
| Sprint 18 | Scaffold iOS app, Core FFI integration, manual URL scanner, local pack loading, local settings/history, platform feasibility research (Safari/SMS) |
| Sprint 19 | Share extension, QR scanner, Safari extension (if approved), SMS filter (if approved), result/warning UI, settings/history UI, accessibility pass |
| Sprint 22 | App Store privacy label review, final no-network validation, App Store readiness checklist |

---

## 6. Quality Gates Owned

| Gate | When |
|---|---|
| Swift unit tests (`xcodebuild test`) | Every PR |
| SwiftLint | Every PR |
| FFI smoke test (core scan via Swift) | Sprint 18 onwards |
| No telemetry dependency audit (Swift packages) | Every PR |
| No-network validation | Sprint 19 (CI enforced) |
| App Store privacy label alignment check | Sprint 22 |
| Accessibility audit | Sprint 19 |

---

## 7. Cross-Agent Dependencies (What This Agent Consumes)

| Dependency | Source Agent |
|---|---|
| `pg-ffi` static library (`.a`) + C header | AGENT_CORE_ENGINE.md |
| `RiskDecision`, `ScanContext` (C struct / JSON schema) | AGENT_CORE_ENGINE.md |
| `LicenseState`, activation/regeneration (via `pg-license` FFI) | AGENT_BACKEND_LICENSING.md |
| Signed local rule packs | AGENT_RULEPACK_DATA.md |
| iOS CI build jobs | AGENT_INFRASTRUCTURE_CICD.md |
| Platform feasibility documentation | Self-produced in Sprint 18 |

---

## 8. Documentation Ownership

| Document | Location |
|---|---|
| iOS architecture overview | `docs/ios/ARCHITECTURE.md` |
| FFI bridge contract | `docs/ios/FFI_CONTRACT.md` |
| Platform feasibility decision | `docs/ios/PLATFORM_FEASIBILITY.md` |
| App Store submission guide | `docs/ios/APP_STORE_SUBMISSION.md` |
| Privacy label alignment | `docs/ios/PRIVACY_LABELS.md` |
| Release checklist | `docs/ios/RELEASE_CHECKLIST.md` |
