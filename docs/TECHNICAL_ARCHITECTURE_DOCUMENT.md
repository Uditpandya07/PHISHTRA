# PhishGuard AI Technical Architecture Document

**Version:** 1.0  
**Date:** April 26, 2026  
**Status:** Draft for technical review  
**Related Documents:** `BUSINESS_REQUIREMENTS_DOCUMENT.md`, `IMPLEMENTATION_PLAN.md`  

---

## 1. Executive Summary

PhishGuard AI is an offline-first anti-phishing product for individual users. It protects users from deceptive URLs embedded in email, SMS, browser pages, notifications, QR codes, copied links, and chat notifications where the operating system exposes them with user permission. The product will ship as:

- Browser extensions for Chrome, Edge, Firefox, and Safari.
- Mobile apps for Android and iOS.
- Desktop apps/background services for Windows, macOS, and Linux.

The core product promise is local protection without sending user URLs, messages, browsing history, or notification content to company servers. The only external network dependency is a signed product update channel for application binaries, rule packs, allowlists, blocklists, and offline ML model packs.

The recommended architecture uses a shared Rust detection core compiled to WebAssembly for browser extensions and linked through native FFI for mobile and desktop. Platform-specific shells handle interception, user interface, settings, storage, and operating-system permissions.

---

## 2. Product Feasibility and Market View

### 2.1 Use Case Validity

The use case is strong. Phishing is not limited to email anymore; it arrives through SMS, WhatsApp/Telegram notifications, social media messages, QR codes, ads, fake government portals, payment links, and support scams. Users increasingly need protection at the moment of click, not only at the email gateway.

Recent public indicators support demand:

- APWG reported over 1 million phishing attacks in Q1 2025 and 1.13 million in Q2 2025, with financial/payment, SaaS/webmail, and ecommerce among the most targeted sectors.
- FBI IC3 reported 859,532 suspected internet crime complaints and more than USD 16 billion in reported losses in 2024; phishing/spoofing was among the top cybercrime categories by complaint count.
- FBI also warned in 2025 about spoofed government reporting sites, which directly matches the product's concern around trusted-looking government and institutional links.

### 2.2 Existing Product Coverage

Current antivirus, browser, and platform products already cover part of the problem:

- Chrome, Edge, Firefox, Safari, Android, and iOS include safe-browsing style protections.
- Antivirus suites often include web reputation, email scanning, and browser protection.
- Email providers filter many malicious messages before delivery.
- Mobile OS vendors provide SMS filtering and link safety features, but with strict privacy and sandboxing limits.

However, gaps remain:

- Protection is fragmented across browser, email, SMS, and chat surfaces.
- Many protections are cloud-backed; privacy-sensitive users may prefer local-only inspection.
- Mobile chat and notification link warnings are inconsistent.
- Regional phishing, typo-squatting of local banks/government services, UPI/payment scams, and local-language deception may be under-served by generic products.
- Existing warnings often explain too little, causing users to ignore them.

### 2.3 Recommended Niche

The strongest initial niche is:

1. Browser extension MVP for explicit, explainable URL warnings.
2. Android companion app for notification scanning, clipboard scanning, QR scanning, and local VPN/DNS domain blocking.
3. Privacy-first positioning: "your links and messages stay on your device."
4. India/regional scam specialization, later generalized to other markets.

iOS and desktop should follow with realistic scope because OS restrictions limit universal interception.

---

## 3. Architecture Principles

1. **Offline-first by design:** URL classification, explanation, warning decisions, history, and user allow/deny preferences run locally.
2. **Network only for updates:** No lookup APIs, no cloud scoring, no URL submission, no analytics beacons, no third-party telemetry SDKs.
3. **Shared core, platform-native edges:** One detection engine is reused; each platform has its own UI and interception layer.
4. **Privacy minimum:** Store only normalized URL/domain evidence needed for user history and debugging. Allow user-controlled deletion.
5. **Explicit user control:** High-risk navigation is blocked first, then allowed only after a deliberate override flow.
6. **Explainable warnings:** Warnings must state the specific risk signals, not only show a generic red screen.
7. **Permissive licensing:** Prefer MIT, Apache-2.0, BSD, ISC, MPL-2.0 where acceptable. Avoid GPL/AGPL dependencies in distributed client code unless a deliberate open-source legal review accepts them.
8. **No HTTPS man-in-the-middle by default:** Do not install root certificates or decrypt HTTPS traffic. Use browser extension APIs, DNS/domain filtering, URL handoff, and notification/clipboard scanning instead.

---

## 4. Scope

### 4.1 In Scope

- URL extraction and normalization.
- Homograph, typo-squatting, punycode, suspicious TLD, and domain-age heuristics where offline data is available.
- Offline blocklist and allowlist matching.
- Offline ML model scoring using URL lexical features and compact classical/ONNX models where feasible.
- Local explanation generation.
- Browser navigation blocking and warning pages.
- Android notification scanning with user permission.
- Android local VPN/DNS domain blocking.
- iOS SMS/MMS message filter extension for unknown senders.
- iOS Safari extension/content blocker for web protection.
- Desktop tray app, local URL scanner, clipboard scanner, browser companion extension, and optional local DNS/proxy.
- Signed update packs.
- Local-only diagnostics export.

### 4.2 Out of Scope for Standalone V1

- Cloud URL reputation lookup at click time.
- VirusTotal or other external threat-intelligence API calls from client.
- Firebase, Crashlytics, remote analytics, ad attribution SDKs, or third-party telemetry.
- Family dashboard requiring server accounts.
- Enterprise API.
- Real-time cloud feedback pipeline.
- Decrypting HTTPS traffic through a local root certificate.
- Reading private in-app chat content on iOS.
- Guaranteed interception of every link click in every mobile app.

---

## 5. High-Level Architecture

```text
                          Signed Update Channel
                         app binaries / rule packs
                         model packs / allowlists
                                  |
                                  v
+-----------------------------------------------------------------------+
|                         Platform Applications                         |
|                                                                       |
|  Browser Extension     Android App        iOS App        Desktop App   |
|  MV3/Safari/WebExt     Kotlin/Compose     Swift/SwiftUI  Tauri/Native  |
|  Warning UI            Notification svc   SMS filter     Tray service  |
|  DNR rules             Local VPN/DNS      Safari ext     Clipboard     |
|  WASM core             Rust FFI           Rust FFI       Rust FFI      |
+----------------------------+----------------+-------------------------+
                             |
                             v
+-----------------------------------------------------------------------+
|                         Shared Detection Core                         |
|                                                                       |
|  URL parser/canonicalizer                                             |
|  Feature extraction                                                    |
|  Rule engine                                                           |
|  Reputation database reader                                            |
|  ML inference adapter                                                  |
|  Explanation generator                                                 |
|  Decision policy                                                       |
+----------------------------+------------------------------------------+
                             |
                             v
+-----------------------------------------------------------------------+
|                          Local Data Layer                             |
|                                                                       |
|  Rules and model packs                                                 |
|  User allowlist/blocklist                                              |
|  Local scan history                                                    |
|  Settings and consent                                                  |
|  Update metadata                                                       |
+-----------------------------------------------------------------------+
```

---

## 6. Core Components

### 6.1 Shared Detection Core

**Language:** Rust  
**Targets:** `wasm32-unknown-unknown`, Android NDK, iOS static library, Windows/macOS/Linux native libraries.

Responsibilities:

- Parse and normalize URLs.
- Convert Unicode domains to punycode and detect homograph risk.
- Extract host, registrable domain, subdomain, path, query, scheme, and port.
- Detect suspicious URL features.
- Match local threat rules.
- Apply user allowlists and blocklists.
- Run offline ML inference where available.
- Produce a `RiskDecision`.
- Produce short human-readable explanation reasons.

Example decision object:

```json
{
  "url": "https://login-sbi.example.com/verify",
  "normalized_host": "login-sbi.example.com",
  "risk_level": "high",
  "score": 91,
  "action": "block_with_override",
  "reasons": [
    "Domain is not owned by the claimed brand",
    "Banking keyword appears in an unrelated domain",
    "URL contains credential collection words"
  ],
  "matched_signals": ["brand_impersonation", "credential_path", "suspicious_subdomain"]
}
```

### 6.2 URL Parser and Canonicalizer

Required behavior:

- Reject malformed URLs safely.
- Normalize scheme and host case.
- Decode percent-encoding only where safe.
- Convert internationalized domain names to ASCII punycode.
- Extract eTLD+1 using the Public Suffix List.
- Strip tracking parameters for matching where appropriate, while preserving the original URL for display.
- Resolve redirector patterns where statically obvious, such as `url=`, `u=`, `redirect=`, and `target=`.

Recommended libraries:

- Rust `url` crate, MIT/Apache-2.0.
- Rust `idna` crate, MIT/Apache-2.0.
- Public Suffix List data, MPL-2.0 compatible use with attribution.

### 6.3 Feature Extraction

Feature categories:

- Domain reputation: exact domain, eTLD+1, subdomain patterns.
- Brand impersonation: bank/government/commercial keywords in unrelated domains.
- Typosquatting: edit distance, keyboard-neighbor substitution, missing/extra characters.
- Homograph: Unicode confusables, mixed scripts, punycode use.
- URL structure: excessive subdomains, unusual ports, IP literal, embedded credentials, suspicious path/query tokens.
- Security posture: HTTP scheme, invalid scheme, misleading HTTPS claims in hostname/path.
- Shortener/redirector: known shorteners and suspicious redirect parameters.
- Fresh-domain signal from offline update pack if available.
- QR-code context signal when URL came from QR scan.

### 6.4 Rule Engine

Rule types:

- Exact domain block.
- Domain suffix block.
- Exact URL hash block.
- Regex/pattern rules with strict complexity limits.
- Brand impersonation rules.
- Known legitimate brand allowlist.
- Regional scam templates.
- User-defined allow/block rules.

Rules must be compiled into a compact binary format for fast startup and low memory use.

### 6.5 ML Inference

The product should not depend on ML alone. Use ML as one signal inside the decision policy.

V1 approach (committed):

- **Primary model:** gradient-boosted tree or logistic model over lexical URL features. This is a V1 requirement, not optional.
- **Implementation:** `pg-model` crate with trained classical model included in signed model packs.
- **Training pipeline:** `models/training/` directory with reproducible training scripts and evaluation corpus.
- The ML score is one signal inside the decision policy — rules and ML together determine risk.
- V2 may add a small ONNX model for URL token classification after V1 stabilizes.
- Large transformer models are avoided in browser V1 due to model size, cold-start time, and extension review risk.


Recommended libraries:

- ONNX Runtime, MIT, for native mobile/desktop where size is acceptable.
- `tract` Rust inference, Apache-2.0/MIT, for pure Rust offline inference if model support is sufficient.
- `smartcore`, Apache-2.0/MIT, for classical ML where applicable.

### 6.6 Explanation Generator

The explanation generator maps technical signals to plain-language warnings.

Example warning copy:

```text
This link is likely unsafe.

It looks like a bank login, but the domain is not the bank's official domain.
Entering passwords, OTPs, card details, or UPI PINs here can lead to account theft.
```

Risk levels:

- **Safe:** no warning; optional passive indicator.
- **Low:** passive notification.
- **Medium:** interstitial warning with continue option.
- **High:** block by default with deliberate override.
- **Critical:** block by default; override requires stronger confirmation and is logged locally.

---

## 7. Platform Architecture

### 7.1 Browser Extension

Target browsers:

- Chrome and Edge using Manifest V3.
- Firefox using WebExtensions with current API differences.
- Safari using Safari Web Extension and content blocking where supported.

Core responsibilities:

- Inspect page links before click where content-script access is permitted.
- Intercept main-frame navigations.
- Use declarative rules for known bad domains.
- Use a warning page/interstitial for medium/high/critical decisions.
- Provide popup scanner for pasted URLs.
- Provide context-menu "Scan link" action.
- Maintain local allowlist/blocklist.

Architecture:

```text
Content Script -> Background Service Worker -> WASM Detection Core
      |                    |                         |
      |                    v                         v
      |            Extension Storage          Rule/Model Pack
      v
Warning Page / Modal / Badge
```

Important technical constraints:

- Chrome Manifest V3 prefers `declarativeNetRequest` for blocking/modifying requests.
- Programmatic request blocking is more limited than older `webRequest` blocking designs.
- Rule limits exist, so threat packs must be compact and prioritized.
- Browser extensions cannot reliably scan links inside native apps.

Recommended browser MVP:

- Dynamic/session rules for user allow/block and recent high-confidence threats.
- Static rulesets for packaged high-confidence malicious domains.
- WASM scoring on click and on page link hover/click.
- Warning redirect page for risky navigations.

### 7.2 Android App

Technology:

- Kotlin + Jetpack Compose for UI.
- Rust core via JNI.
- Optional local VPN/DNS mode using `VpnService`.
- `NotificationListenerService` for notification scanning after explicit user permission.

Core responsibilities:

- Scan notification text for URLs when the user grants notification access.
- Warn user from notification if a risky URL is detected.
- Provide local VPN/DNS domain blocking for outbound connections.
- Scan clipboard when user explicitly opens the app or enables opt-in clipboard protection.
- Scan QR codes using on-device camera/vision APIs.
- Provide share-sheet "Scan with PhishGuard" action.
- Maintain local warning history and settings.

Architecture:

```text
NotificationListenerService -> URL Extractor -> Rust Core -> Warning Notification
Share Target / QR Scanner ----^               -> Local History
Local VPN/DNS Service ---------> Domain Rules -> Block Page / System Notification
```

Important constraints:

- Notification access is sensitive and must be clearly explained to users.
- Android cannot universally intercept every click inside every app without invasive accessibility patterns.
- AccessibilityService should be avoided for V1 unless a legal/privacy review confirms necessity and store acceptance risk.
- Local VPN/DNS can block domains but cannot see full HTTPS URL paths without decryption.

### 7.3 iOS App

Technology:

- Swift + SwiftUI.
- Rust core via UniFFI or C ABI where practical.
- Safari Web Extension / content blocker.
- SMS/MMS Message Filter extension.
- Share Extension.

Core responsibilities:

- Scan links pasted into the app.
- Scan links shared to PhishGuard from other apps.
- Protect Safari browsing through Safari extension/content rules.
- Filter SMS/MMS from unknown senders using on-device rules where possible.
- Provide local QR scanner.

Important constraints:

- iOS does not allow an app to read WhatsApp/Telegram/iMessage chats.
- Apple's SMS/MMS filtering only applies to SMS/MMS from unknown senders and not iMessage.
- Message filter extensions have privacy restrictions; network access is not directly available from the extension.
- System-wide URL interception is not generally available for individual consumer apps.
- Network Extension content filtering requires Apple entitlements and has sandbox restrictions.

V1 iOS recommendation:

- Safari extension/content blocker.
- Share Extension.
- SMS/MMS filter for unknown senders.
- QR and paste scanner.
- Defer system-wide Network Extension until entitlement feasibility is confirmed.

### 7.4 Desktop App

Target platforms:

- Windows 10/11 (x86_64; ARM64 evaluation deferred).
- macOS 13+ (deferred to V2).
- Ubuntu LTS and other major Linux distributions (deferred to V2).


Technology:

- Tauri or native shell with Rust backend.
- React/Svelte or platform-native UI.
- Shared Rust core.
- SQLite local storage.

Core responsibilities:

- Tray/menu bar app.
- Local scanner UI.
- Clipboard scanning with explicit opt-in.
- Browser companion extension integration.
- Optional local DNS/proxy domain blocking.
- Local warning history and settings.
- Signed auto-update.

Architecture:

```text
Browser Extension <-> Native Messaging Host <-> Desktop Service
Clipboard Watcher ----------------------------> Rust Core
Local DNS/Proxy ------------------------------> Domain Decision Engine
Tray UI / Settings ---------------------------> Local SQLite
```

Important constraints:

- Desktop cannot see full HTTPS URLs from arbitrary apps without browser integration or TLS interception.
- Installing a root certificate for HTTPS inspection creates security, trust, and support risks; not recommended for consumer V1.
- Browser companion extension is the best way to protect full URLs in browsers.

---

## 8. Data Architecture

### 8.1 Local Storage

Use SQLite for native platforms and browser storage/IndexedDB for extensions.

Tables/collections:

- `settings`: user preferences and consent flags.
- `user_allowlist`: user-approved domains and URLs.
- `user_blocklist`: user-blocked domains and URLs.
- `scan_history`: local-only scan events.
- `rule_pack_metadata`: installed rule pack version, signature, timestamp.
- `model_pack_metadata`: installed model pack version, signature, timestamp.
- `override_log`: local record of high-risk overrides.

Default retention:

- Scan history: 30 days.
- Override log: 90 days.
- User allow/block lists: until user deletes them.
- Diagnostics bundle: generated only on user action.

### 8.2 Rule and Model Packs

Pack types:

- `domain_reputation.pack`
- `brand_allowlist.pack`
- `brand_impersonation.pack`
- `regional_scam_patterns.pack`
- `shortener_redirector.pack`
- `ml_model.onnx` or equivalent compact model
- `ui_strings.pack`

Pack requirements:

- Signed using Ed25519.
- Versioned with semantic version and build timestamp.
- Delta update capable.
- Rollback capable.
- Validated before activation.
- Stored separately from app binary.

### 8.3 Update Channel

The update channel is the only planned external service.

Update flow:

1. Client checks update manifest on a schedule.
2. Client downloads only metadata first.
3. Client verifies manifest signature.
4. Client downloads required packs.
5. Client verifies pack signatures and hashes.
6. Client stages packs.
7. Client atomically activates packs.
8. Client retains previous known-good pack for rollback.

Privacy rules:

- Update requests must not include scanned URLs, browsing history, notification text, or user identifiers.
- Use coarse app version/platform metadata only.
- Provide a setting to disable automatic rule/model updates, with clear safety warning.

---

## 9. Security Architecture

### 9.1 Threat Model

Threats to defend against:

- Phishing domains impersonating banks, government portals, ecommerce, SaaS, and payment services.
- URL shorteners hiding malicious destinations.
- QR-code phishing.
- Homograph and punycode attacks.
- Typosquatting and brand confusion.
- Credential collection pages.
- Malware/ransomware download links.
- Malicious update pack compromise.
- User habituation to warnings.

Threats not fully solvable offline:

- Newly created phishing domains absent from local packs.
- Benign domains compromised after the latest update.
- Full path inspection outside browsers on encrypted HTTPS traffic.
- Private chat content inaccessible due to OS sandboxing.

### 9.2 Client Hardening

- Verify every rule/model pack signature.
- Pin update signing public keys in app binary.
- Use separate signing keys for app binaries and rule packs.
- Use reproducible or auditable build process where feasible.
- Run dependency scanning in CI.
- Run fuzzing for URL parser and rule engine.
- Keep override path deliberate and tamper-resistant.
- Avoid storing raw sensitive message bodies.

### 9.3 Safe Override Design

For high/critical risk links:

- Show full registrable domain prominently.
- Show claimed brand only if detected.
- State potential consequences: password theft, OTP theft, payment fraud, malware.
- Require a timed hold or typed confirmation such as the domain name.
- Record override locally.
- Allow user to report false positive locally; report export is manual only.

---

## 10. Privacy Architecture

Privacy posture:

- No cloud scoring.
- No remote analytics.
- No external crash reporting by default.
- No collection of notification text.
- No collection of browsing history.
- No account requirement for V1.

Local diagnostics:

- User can generate a diagnostics file.
- Diagnostics should redact URLs by default.
- Advanced diagnostics can include raw URLs only after explicit user consent.

Privacy UX:

- Permission screens must explain what is scanned, where it is processed, and what is never uploaded.
- Android notification access must be opt-in and revocable.
- Clipboard monitoring must be opt-in and clearly visible.

---

## 11. Recommended Technology Stack

### 11.1 Shared Core

| Area | Recommendation | License Notes |
|---|---|---|
| Core language | Rust | MIT/Apache ecosystem common |
| WASM build | `wasm-bindgen` | MIT/Apache-2.0 |
| URL parsing | `url` | MIT/Apache-2.0 |
| IDN/punycode | `idna` | MIT/Apache-2.0 |
| Serialization | `serde`, `postcard` | MIT/Apache-2.0 |
| Crypto signatures | `ed25519-dalek` or `ring` | BSD/MIT-style; review versions |
| Local DB native | SQLite via `rusqlite` | SQLite public domain; wrapper license review |
| Testing | `cargo test`, `proptest`, `cargo-fuzz` | Mostly permissive |

### 11.2 Browser

| Area | Recommendation | License Notes |
|---|---|---|
| Extension framework | Plain TypeScript or WXT | MIT; verify dependencies |
| UI | TypeScript + lightweight UI library or React | MIT |
| Rules | Manifest V3 `declarativeNetRequest` | Platform API |
| Storage | Extension storage + IndexedDB | Platform API |
| Build | Vite/Rollup | MIT |

### 11.3 Android

| Area | Recommendation | License Notes |
|---|---|---|
| Language/UI | Kotlin + Jetpack Compose | Apache-2.0 |
| Rust bridge | JNI or UniFFI | UniFFI MPL-2.0; review compatibility |
| Local DB | Room/SQLite or SQLDelight | Apache-2.0 |
| QR scanning | ZXing or ML Kit on-device | ZXing Apache-2.0; ML Kit terms review |
| Local VPN | Android `VpnService` | Platform API |

### 11.4 iOS

| Area | Recommendation | License Notes |
|---|---|---|
| Language/UI | Swift + SwiftUI | Platform |
| Rust bridge | C ABI or UniFFI | Review UniFFI/MPL-2.0 |
| Local DB | SQLite/CoreData | Platform/public domain |
| Safari protection | Safari Web Extension/content blocker | Platform API |
| SMS filtering | IdentityLookup framework | Platform API |

### 11.5 Desktop

| Area | Recommendation | License Notes |
|---|---|---|
| Shell | Tauri | MIT/Apache-2.0 |
| UI | React/Svelte + TypeScript | MIT |
| Native core | Rust | MIT/Apache ecosystem |
| Local DB | SQLite | Public domain |
| Install/update | Tauri updater or custom signed updater | License review |

---

## 12. Repository Structure

Recommended monorepo:

```text
phishguard/
  apps/
    browser-extension/
    android/
    ios/
    desktop/
  crates/
    pg-core/
    pg-url/
    pg-rules/
    pg-model/
    pg-explain/
    pg-update/
    pg-storage/
    pg-ffi/
  packages/
    ui-shared/
    test-fixtures/
  rulepacks/
    schemas/
    compiler/
    samples/
  models/
    training/
    export/
    eval/
  docs/
    TECHNICAL_ARCHITECTURE_DOCUMENT.md
    PRIVACY_MODEL.md
    THREAT_MODEL.md
    PLATFORM_LIMITATIONS.md
  ci/
    scripts/
```

Separation of concerns:

- `pg-url`: parsing and normalization only.
- `pg-rules`: compiled rule matching only.
- `pg-model`: model loading and inference only.
- `pg-explain`: maps signals to explanation text.
- `pg-core`: orchestration and decision policy.
- `pg-update`: signed update pack verification and activation.
- Platform apps: permissions, UI, storage adapters, and OS integration.

---

## 13. Detection Decision Policy

Decision inputs:

- User allow/block list.
- Signed official allowlist.
- Signed official blocklist.
- Rule matches.
- ML score.
- Context source: browser click, notification, QR, clipboard, SMS.
- Destination type: login, payment, file download, executable/APK, form.

Decision precedence:

1. User blocklist -> block.
2. User allowlist -> allow unless critical malware rule matches.
3. Critical signed blocklist -> block.
4. Brand impersonation high confidence -> block with override.
5. ML high score plus suspicious rules -> block with override.
6. Medium score or suspicious context -> warn.
7. Low/no signal -> allow.

Policy must be configurable through signed policy packs so thresholds can improve without binary updates.

---

## 14. User Experience Architecture

### 14.1 Warning Types

| Risk | UI Treatment | Override |
|---|---|---|
| Low | Badge/passive notice | Not required |
| Medium | Warning interstitial | Single confirmation |
| High | Full-screen warning | Hold/typed confirmation |
| Critical | Full-screen danger warning | Strong confirmation; local log |

### 14.2 Warning Content

Warnings should show:

- Destination domain.
- Claimed brand if detected.
- Why it is risky.
- What can happen if user proceeds.
- Safer action: close, go to official site manually, scan again, add trusted domain.

Warnings should not overload users with raw technical jargon.

### 14.3 Accessibility

- WCAG AA contrast.
- Large text mode.
- Screen reader labels.
- Localized warnings.
- No color-only risk communication.

---

## 15. Observability Without Cloud Analytics

Because the product is standalone, standard cloud KPIs in the BRD need adjustment.

Local metrics:

- Number of URLs scanned.
- Number of warnings shown.
- Number of blocks.
- Number of overrides.
- False-positive reports saved locally.
- Rule/model version.
- App crashes recorded locally where platform permits.

User-controlled export:

- User can export anonymized metrics manually.
- Beta builds may include opt-in telemetry only if explicitly accepted and technically separable from production privacy promise.

Product KPIs that do not require telemetry:

- Store ratings and reviews.
- Download counts from app stores.
- Support tickets.
- Beta panel studies.
- Local benchmark test suite.
- Synthetic phishing corpus evaluation.

---

## 16. Testing Strategy

### 16.1 Core Tests

- URL parser unit tests.
- IDN/punycode tests.
- Homograph detection tests.
- Public suffix extraction tests.
- Rule matching tests.
- Model score stability tests.
- Explanation snapshot tests.
- Update signature verification tests.
- Fuzz testing for malformed URLs.

### 16.2 Platform Tests

Browser:

- Extension install/update tests.
- Navigation interception tests.
- DNR ruleset limit tests.
- Warning page tests.
- WASM load and latency tests.

Android:

- Notification listener permission flow.
- Notification URL extraction.
- Local VPN/domain blocking.
- Battery and memory tests.
- QR scan tests.

iOS:

- Safari extension tests.
- SMS/MMS filter tests with unknown sender cases.
- Share extension tests.
- App Store entitlement review checks.

Desktop:

- Tray startup tests.
- Native messaging bridge tests.
- Clipboard opt-in tests.
- Local DNS/proxy tests.
- Installer and updater tests.

### 16.3 Quality Targets

| Metric | Target V1 |
|---|---|
| Browser click decision latency | p95 under 150 ms after WASM warmup |
| Native decision latency | p95 under 100 ms |
| Browser extension package | Under store-specific practical limits; aim under 10 MB |
| Android memory idle | Under 80 MB |
| Desktop memory idle | Under 120 MB |
| False positive rate on curated legitimate corpus | Under 0.5% |
| Detection rate on curated phishing corpus | Above 95% |
| Critical parser crashes | 0 |
| Critical dependency CVEs | 0 accepted at release |

---

## 17. Release Plan Adjusted From BRD

### Phase 1: Browser MVP

Deliver:

- Chrome/Edge extension.
- Local WASM detection core.
- Static and dynamic rulesets.
- Warning page.
- URL paste scanner.
- User allow/block list.
- Signed rule/model update pack support.

Do not deliver in Phase 1:

- Backend API.
- VirusTotal integration.
- Cloud analytics.
- User accounts.

### Phase 2: Android App

Deliver:

- Notification scanning.
- Share target.
- QR scanner.
- Local VPN/DNS blocking.
- Rust core JNI.
- Offline packs.

Defer:

- Family accounts.
- Push notifications.
- Cloud dashboards.

### Phase 3: Desktop App

Deliver:

- Tray app.
- Native messaging bridge with browser extension.
- Clipboard scanner.
- Local DNS/proxy domain blocking.
- Signed updater.

Defer:

- Full HTTPS inspection.
- Enterprise management.

### Phase 4: iOS App

Deliver:

- Safari extension/content blocker.
- SMS/MMS filter for unknown senders.
- Share extension.
- QR/paste scanner.

Research:

- Network Extension entitlement feasibility.
- Consumer App Store acceptability for content filter use.

---

## 18. Major Technical Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Offline-only detection misses zero-day phishing | False negatives | Frequent signed updates, strong heuristics, regional packs |
| Browser rule limits constrain blocklists | Some threats not in DNR | Prioritize high-confidence rules, use WASM on click |
| iOS cannot inspect chat apps | Reduced coverage | Safari, SMS, share extension, QR scanner positioning |
| Android notification permission scares users | Lower adoption | Clear privacy copy, local-only promise, optional setup |
| False positives on banking/government sites | Trust loss | Strong allowlist, conservative policy, fast local correction |
| Warning fatigue | Users override | Tiered warnings, specific explanations, deliberate override |
| Update channel compromise | Severe security risk | Ed25519 signing, key separation, rollback, transparency log later |
| GPL/AGPL dependency accidentally included | Licensing conflict | CI license scanning and dependency approval |

---

## 19. Open Decisions

1. Exact product name and package identifiers.
2. Whether desktop V1 uses Tauri or fully native UI.
3. Whether Android V1 includes local VPN/DNS blocking or launches first with notification/share/QR scanning.
4. Whether iOS Network Extension entitlement is realistic for consumer distribution.
5. Whether beta builds can include opt-in telemetry without weakening the privacy promise.
6. Final ML approach: classical lexical model only vs. ONNX model.
7. Regional launch focus: India first vs. broader English-speaking market.

---

## 20. Source References

Current platform and market references checked while preparing this TAD:

- Chrome `declarativeNetRequest`: https://developer.chrome.com/extensions/declarativeNetRequest
- MDN WebExtensions `declarativeNetRequest`: https://developer.mozilla.org/docs/Mozilla/Add-ons/WebExtensions/API/declarativeNetRequest
- Android `NotificationListenerService`: https://developer.android.com/reference/android/service/notification/NotificationListenerService.html
- Android `VpnService`: https://developer.android.com/reference/android/net/VpnService
- Apple SMS/MMS Message Filtering: https://developer.apple.com/documentation/identitylookup/sms-and-mms-message-filtering
- Apple Network Extension content filters: https://developer.apple.com/documentation/networkextension/content-filter-providers
- APWG Phishing Activity Trends Reports: https://apwg.org/trendreports
- FBI IC3 2024 Internet Crime Report press release: https://www.fbi.gov/news/press-releases/fbi-releases-annual-internet-crime-report
- FBI spoofed IC3 website warning: https://www.ic3.gov/PSA/2025/PSA250919

---

## 21. Conclusion

There is a real product opportunity, especially for a privacy-first, offline-first, explainable anti-phishing tool focused on browser and mobile-user workflows. The strongest architecture is not a cloud security service copied into an app; it is a local protection engine distributed across platform-specific interception surfaces.

The most realistic path is:

1. Win the browser extension use case first.
2. Add Android for notification, QR, clipboard/share, and domain blocking.
3. Add desktop as a companion service plus browser integration.
4. Add iOS with Safari, SMS filtering, share, and QR scanning while respecting platform limits.

This architecture gives the product a credible niche against antivirus suites: private local scanning, clearer warnings, regional scam intelligence, and consistent user education at the moment of risk.
