# AGENT: Android

**Parent Orchestrator:** `.agents/APEX.md`  
**Version:** 1.0  
**Domain:** Android mobile application

---

## 1. Scope

This agent owns all files under:

```
apps/android/
```

### Detailed Ownership

| Directory | Responsibility |
|---|---|
| `apps/android/app/` | Main application module (Kotlin, Compose) |
| `apps/android/app/src/main/` | App source: Activities, ViewModels, Compose screens |
| `apps/android/app/src/main/jni/` | JNI bridge to Rust core |
| `apps/android/services/` | Background services: notification listener, share target, QR scanner service |
| `apps/android/storage/` | Android storage adapter (SQLite or Room, wrapping `pg-storage` interface) |
| `apps/android/ui/` | Compose UI components: scanner screen, result screen, warning screen, settings, history |
| `apps/android/build/` | Build configurations, Gradle files, signing configs |

### Out of Scope

- `crates/` — AGENT_CORE_ENGINE.md owns this (including `pg-ffi` JNI bindings)
- `apps/browser-extension/`, `apps/ios/`, `apps/desktop/` — respective platform agents
- `backend/` — AGENT_BACKEND_LICENSING.md
- `ci/` — AGENT_INFRASTRUCTURE_CICD.md
- `rulepacks/`, `models/` — their respective agents

---

## 2. Hard Constraints

- **RULE-P1:** The Android app MUST NEVER upload scanned URLs, browsing history, QR scan results, or notification content to external servers. The no-network build check enforces this.
- **RULE-P2:** No telemetry SDK, analytics SDK, Firebase Crashlytics, or ad-attribution SDK may be included as a Gradle dependency.
- **RULE-P3:** Notification content MUST NOT be stored in local history. Only the scan decision metadata (risk level, reason codes, timestamp) may be stored, never raw notification text.
- **RULE-P4:** Notification scanning MUST require explicit user permission (Android `BIND_NOTIFICATION_LISTENER_SERVICE`). The app MUST NOT silently activate notification access.
- **RULE-P5:** Raw notification text and clipboard content MUST be discarded from memory immediately after scanning. Do not log or persist.
- **RULE-P6:** QR code content MUST be scanned locally. No image or URL is uploaded for cloud-based QR decoding.
- **RULE-Q4:** No production build may stub out license enforcement.
- JNI boundary MUST be kept thin: pass normalized URL string + `ScanContext` in, receive `RiskDecision` JSON out. No complex objects cross JNI.
- App MUST support Android 8.0 (API 26) minimum or as determined by product scope decision.
- Build flavors: `debug` (development), `release` (production, ProGuard/R8 obfuscation enabled).

---

## 3. Architecture Pattern

```
[User input: typed URL / paste / QR / share / notification]
        ↓
[Platform service layer]
  ├── ManualScannerActivity   (user types/pastes URL)
  ├── ShareTargetActivity     (Android share sheet)
  ├── QRScannerActivity       (camera QR decode → URL)
  └── NotificationListenerService (Proactive URL extraction from incoming messages)
        ↓
[JNI → [pg-core.scan_batch(urls, ScanContext)]  (High-speed proactive matching)
[RiskDecision Batch Result]
        ↓
[Proactive Warning Notifications]
        ↓
[Local storage: scan decision log (no raw URL storage by default)]
```

---

## 4. JNI Contract Rules

- JNI function names MUST follow the pattern: `Java_com_phishguard_<module>_<ClassName>_<methodName>`.
- JNI MUST NOT hold references to Java objects across calls (no global refs without documented lifecycle).
- JNI bridge MUST handle Rust panics gracefully — panics MUST be caught at the FFI boundary and returned as a `ScanError` JSON rather than crashing the JVM.
- All JNI tests MUST run on Android emulator in CI; physical device tests are supplementary.

---

## 5. Sprint Responsibilities

| Sprint | Tasks |
|---|---|
| Sprint 0 | Create `apps/android/README.md` with scope, deferred status, expected integration points, no-telemetry rule |
| Sprint 11 | Scaffold Kotlin/Compose app, JNI integration, local storage, settings model, manual URL scanner service |
| Sprint 12 | Share target scanner, QR scanner service, notification listener, warning notification, VPN/DNS feasibility research |
| Sprint 13 | Compose UI screens (scanner, result/warning, share result, QR flow, settings, history, allowlist/blocklist), permission onboarding, accessibility |
| Sprint 14 | Battery/memory profiling, release signing, Play Store policy review, final no-network validation, beta candidate packaging |

---

## 6. Quality Gates Owned

| Gate | When |
|---|---|
| Android unit tests (`./gradlew test`) | Every PR |
| Android lint | Every PR |
| JNI smoke test on emulator | Sprint 11 onwards |
| Compose UI tests | Sprint 13 onwards |
| No telemetry dependency tree check | Every PR |
| No-network production build validation | Sprint 14 (CI enforced) |
| Battery/memory profiling report | Sprint 14 |
| Play Store policy checklist | Sprint 14 |

---

## 7. Cross-Agent Dependencies (What This Agent Consumes)

| Dependency | Source Agent |
|---|---|
| `pg-ffi` AAR / `.so` native library | AGENT_CORE_ENGINE.md |
| `RiskDecision`, `ScanContext` (JSON schema for JNI) | AGENT_CORE_ENGINE.md |
| `LicenseState`, activation/regeneration flows | AGENT_BACKEND_LICENSING.md (`pg-license` JNI binding) |
| Signed local rule packs | AGENT_RULEPACK_DATA.md |
| Android CI build jobs | AGENT_INFRASTRUCTURE_CICD.md |

---

## 8. Documentation Ownership

| Document | Location |
|---|---|
| Android architecture overview | `docs/android/ARCHITECTURE.md` |
| JNI bridge contract | `docs/android/JNI_CONTRACT.md` |
| Notification scanner permission guide | `docs/android/NOTIFICATION_PERMISSIONS.md` |
| VPN/DNS feasibility decision | `docs/android/VPN_DNS_FEASIBILITY.md` |
| Play Store submission guide | `docs/android/PLAY_STORE_SUBMISSION.md` |
| Release checklist | `docs/android/RELEASE_CHECKLIST.md` |
