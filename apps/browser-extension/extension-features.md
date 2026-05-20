# PhishGuard Browser Extension — Features & Enhancement Roadmap

> **Document Version:** 1.0  
> **Status:** 🟢 Current Implementation Analysis + 🟡 Enhancement Recommendations  
> **Last Updated:** 2 May 2026  
> **Target:** Market-ready, enterprise-grade anti-phishing browser extension

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Current Architecture Overview](#2-current-architecture-overview)
3. [Current Feature Inventory](#3-current-feature-inventory)
4. [Critical Gaps & Enhancements](#4-critical-gaps--enhancements)
5. [Market-Ready Feature Roadmap](#5-market-ready-feature-roadmap)
6. [Enterprise & Compliance Features](#6-enterprise--compliance-features)
7. [Performance & Scalability](#7-performance--scalability)
8. [User Experience Enhancements](#8-user-experience-enhancements)
9. [Security Hardening](#9-security-hardening)
10. [Testing & Quality Assurance](#10-testing--quality-assurance)
11. [Monetization & Licensing](#11-monetization--licensing)
12. [Implementation Priority Matrix](#12-implementation-priority-matrix)

---

## 1. Executive Summary

PhishGuard is a sophisticated browser extension that provides **real-time phishing URL detection** using a **WASM-based detection core** with **local, privacy-preserving scanning**. The extension currently implements:

- **Proactive Link Shield**: In-page badge injection next to links showing risk levels
- **Navigation Interception**: Blocks/redirects to warning page for risky URLs
- **Social Platform Detection**: Gmail, WhatsApp Web, Telegram Web, and 15+ other platforms
- **Deliberate Override System**: Multi-step confirmation with single-use tokens for high-risk overrides
- **User Rules**: Allow/block domain management
- **License Enforcement**: Trial, activation, and expiry management
- **Scan History**: Paginated history with retention controls

### Current Strengths

| Area | Rating | Notes |
|------|--------|-------|
| Detection Engine | ⭐⭐⭐⭐⭐ | WASM-based, local, privacy-preserving, 16+ rules |
| Architecture | ⭐⭐⭐⭐⭐ | Well-modularized, typed messages, three-phase init |
| Performance | ⭐⭐⭐⭐⭐ | <50ms init, batch scanning, viewport-only scanning |
| Privacy | ⭐⭐⭐⭐⭐ | No network calls, URL hashing, local-only storage |
| Social Platform Support | ⭐⭐⭐⭐ | 15+ platforms, iframe detection, social adaptors |
| Warning Page UX | ⭐⭐⭐⭐ | State machine, token system, keyboard shortcuts, a11y |
| License System | ⭐⭐⭐ | Functional but limited to basic trial/activation |

### Key Enhancement Areas

| Area | Priority | Impact |
|------|----------|--------|
| ML/AI Detection Models | 🔴 Critical | Catches zero-day phishing that rules miss |
| Real-Time Threat Intelligence Feed | 🔴 Critical | Updates detection without extension updates |
| Phishing URL Reporting | 🔴 Critical | Community-driven threat database |
| Heuristic & Behavioral Analysis | 🟡 High | Detects obfuscated/encoded phishing URLs |
| Enterprise Dashboard & Reporting | 🟡 High | B2B market readiness |
| Cross-Platform Sync | 🟡 High | User rules, history, settings across devices |
| Advanced Anti-Evasion | 🟡 High | Detects homograph attacks, punycode abuse |
| Content Security Policy Scanner | 🟢 Medium | Scans page CSP headers for weaknesses |
| Form Detection & Credential Protection | 🟢 Medium | Detects credential harvesting forms |
| Download Scanning | 🟢 Medium | Scans downloaded files for malicious content |

---

## 2. Current Architecture Overview

### 2.1 Component Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                        Browser Extension                             │
│                                                                      │
│  ┌─────────────────────┐    ┌──────────────────────────────────┐    │
│  │   Content Script     │    │    Background Service Worker     │    │
│  │   (per-tab, MV3)     │    │    (singleton, MV3)              │    │
│  │                      │    │                                  │    │
│  │  ┌─────────────────┐ │    │  ┌────────────────────────────┐ │    │
│  │  │ LinkShield       │ │◄───►  │ ScannerService             │ │    │
│  │  │ (Badge Injection)│ │    │  │ (WASM Orchestration)       │ │    │
│  │  └─────────────────┘ │    │  └────────────────────────────┘ │    │
│  │  ┌─────────────────┐ │    │  ┌────────────────────────────┐ │    │
│  │  │ DomScanner       │ │    │  │ NavigationInterceptor     │ │    │
│  │  │ (DOM Observation)│ │    │  │ (URL Blocking)            │ │    │
│  │  └─────────────────┘ │    │  └────────────────────────────┘ │    │
│  │  ┌─────────────────┐ │    │  ┌────────────────────────────┐ │    │
│  │  │ ProactiveObserver│ │    │  │ Pack Manager              │ │    │
│  │  │ (Text-URL Scan)  │ │    │  │ (Rule Loading)            │ │    │
│  │  └─────────────────┘ │    │  └────────────────────────────┘ │    │
│  │  ┌─────────────────┐ │    │  ┌────────────────────────────┐ │    │
│  │  │ SocialAdaptors   │ │    │  │ Override Token System     │ │    │
│  │  │ (Platform-Spec.) │ │    │  │ (Single-Use Tokens)       │ │    │
│  │  └─────────────────┘ │    │  └────────────────────────────┘ │    │
│  │  ┌─────────────────┐ │    │  ┌────────────────────────────┐ │    │
│  │  │ ThreatDialog     │ │    │  │ User Rules Storage        │ │    │
│  │  │ ToastNotif.      │ │    │  │ (Allow/Block Lists)       │ │    │
│  │  │ ProactiveAlert   │ │    │  └────────────────────────────┘ │    │
│  │  └─────────────────┘ │    │  ┌────────────────────────────┐ │    │
│  └─────────────────────┘    │  │ Scan History (Paginated)   │ │    │
│                              │  └────────────────────────────┘ │    │
│  ┌─────────────────────┐    │  ┌────────────────────────────┐ │    │
│  │   Warning Page       │    │  │ License Manager           │ │    │
│  │   (Interstitial)     │◄───►  │ (Trial/Activation/Expiry) │ │    │
│  └─────────────────────┘    │  └────────────────────────────┘ │    │
│                              │                                  │    │
│  ┌─────────────────────┐    │  ┌────────────────────────────┐ │    │
│  │   Popup              │    │  │ Diagnostics & Logging     │ │    │
│  │   (Browser Action)   │◄───►  └────────────────────────────┘ │    │
│  └─────────────────────┘    │                                  │    │
│                              │  ┌────────────────────────────┐ │    │
│  ┌─────────────────────┐    │  │ WASM Detection Core        │ │    │
│  │   Settings Page      │    │  │ (Rust → WASM)             │ │    │
│  │   (Options)          │◄───►  └────────────────────────────┘ │    │
│  └─────────────────────┘    │                                  │    │
└─────────────────────────────────────────────────────────────────────┘
```

### 2.2 Detection Pipeline

```
URL Discovery → SeenUrlSet Dedup → Debounced Collector → SCAN_BATCH Message
    → Background ScannerService → WASM scanUrl/scanBatch → RiskDecision
    → LINK_SHIELD_RESULTS (chunked) → StreamedResultAccumulator
    → linkShieldCallback → applyScanResults → Badge Colour Update
    → ProactiveAlert / ToastNotification (for threats)
```

### 2.3 Navigation Interception Flow

```
User clicks link → chrome.webNavigation.onBeforeNavigate
    → NavigationInterceptor.decideNavigation()
    → ScannerService.scanUrl() → RiskDecision
    → If risk >= threshold → Redirect to warning page
    → Warning page → User confirms → Override token → Navigate
```

---

## 3. Current Feature Inventory

### 3.1 Detection Capabilities

| Feature | Status | Details |
|---------|--------|---------|
| WASM-based URL scanning | ✅ Implemented | Rust core compiled to WASM, local execution |
| Rule-based detection | ✅ Implemented | 16 rules in sample-rules.json |
| Batch scanning | ✅ Implemented | Groups up to 50 URLs per WASM call |
| Tab-scoped dedup cache | ✅ Implemented | Prevents re-scanning same URL in same tab |
| Fail-open safety | ✅ Implemented | WASM unavailable → allow navigation |
| Scan timeout (1000ms) | ✅ Implemented | Prevents slow scans from blocking UX |
| Pre-warmed safe domains | ✅ Implemented | 15+ major brand domains bypass scanning |
| Global Trust List | ✅ Implemented | 50+ trusted domains skip content script |
| Redirector unwrapping | ✅ Implemented | Unwraps Gmail/Outlook redirectors |
| URL length validation | ✅ Implemented | Max 8192 characters |
| Pack loading & verification | ✅ Implemented | Signed pack verification |

### 3.2 Content Script Features

| Feature | Status | Details |
|---------|--------|---------|
| Link Shield badge injection | ✅ Implemented | Shadow DOM, shield icon (🛡️) |
| Threat-only rendering | ✅ Implemented | Safe/Low badges removed after scan |
| Flow-aware positioning | ✅ Implemented | inline-flex, no layout shift |
| Same-domain whitelisting | ✅ Implemented | Skips badges for same-domain links |
| DomBatcher (rAF batching) | ✅ Implemented | Prevents layout thrashing |
| Three-phase initialization | ✅ Implemented | Phase 1 (sync), Phase 2 (immediate), Phase 3 (deferred) |
| Viewport-only scanning | ✅ Implemented | Only scans visible links |
| MutationObserver | ✅ Implemented | Catches dynamically added links |
| IntersectionObserver | ✅ Implemented | Detects when page becomes visible |
| Scroll debounce listener | ✅ Implemented | 200ms debounce |
| Text-URL extraction | ✅ Implemented | Regex-based URL extraction from text |
| Social platform detection | ✅ Implemented | 15+ platforms, iframe allowlist |
| Social adaptors | ✅ Implemented | Gmail, WhatsApp, Telegram |
| ProactiveAlert (floating banner) | ✅ Implemented | Red ribbon for High/Critical threats |
| ToastNotification | ✅ Implemented | Bottom viewport toast, auto-dismiss |
| ThreatDialog | ✅ Implemented | Modal with risk details, signals |
| Streamed result accumulator | ✅ Implemented | Chunked scan results processing |
| Iframe early-exit | ✅ Implemented | Minimal init for non-social iframes |
| Pipeline diagnostics | ✅ Implemented | `__PHISHGUARD_DIAG` global |

### 3.3 Navigation Interception

| Feature | Status | Details |
|---------|--------|---------|
| Pre-click navigation blocking | ✅ Implemented | webNavigation.onBeforeNavigate |
| Warning page interstitial | ✅ Implemented | Full-page warning with risk details |
| Medium risk: single-click continue | ✅ Implemented | Simple override flow |
| High/Critical: deliberate override | ✅ Implemented | 5s cooldown + checkbox/type confirmation |
| Single-use override tokens | ✅ Implemented | 30s expiry, SHA-256 URL binding |
| Token countdown with progress bar | ✅ Implemented | Visual countdown with colour changes |
| Override logging | ✅ Implemented | Hashed URL, risk level, signals |
| User rules (allow/block) | ✅ Implemented | Persistent per-domain rules |
| Keyboard shortcuts | ✅ Implemented | ESC, Enter, Tab navigation |
| Screen reader announcements | ✅ Implemented | ARIA live regions |
| URL display safety | ✅ Implemented | Truncation, sensitive param redaction |
| Favicon update | ✅ Implemented | Risk-coloured shield favicon |
| State machine | ✅ Implemented | 9-state warning page lifecycle |

### 3.4 Popup & Settings

| Feature | Status | Details |
|---------|--------|---------|
| License gate | ✅ Implemented | Trial/activation/expiry enforcement |
| Activation screen | ✅ Implemented | License key entry |
| Regeneration flow | ✅ Implemented | License regeneration |
| Scanner locked overlay | ✅ Implemented | Shows when license expired |
| Threats on this page | ✅ Implemented | Summary of detected threats |
| Manual URL scanner | ✅ Implemented | PopupScanner component |
| License badge & warning banner | ✅ Implemented | Shows license state |
| Settings: License management | ✅ Implemented | View/activate/deactivate |
| Settings: User rules management | ✅ Implemented | View/remove allow/block domains |
| Settings: Scan history view | ✅ Implemented | Paginated history with details |
| Settings: Diagnostics panel | ✅ Implemented | System diagnostics & logs |
| Settings: Pack import (dev) | ✅ Implemented | Manual signed pack import |

### 3.5 Privacy & Security

| Feature | Status | Details |
|---------|--------|---------|
| Local-only scanning | ✅ Implemented | No network calls for detection |
| URL hashing for logs | ✅ Implemented | SHA-256 hashing |
| Sensitive param redaction | ✅ Implemented | Password, token, secret, etc. |
| No raw URL in tooltips | ✅ Implemented | Only host + signal names |
| Shadow DOM isolation | ✅ Implemented | Badges, dialogs, toasts, alerts |
| CSP on warning page | ✅ Implemented | Locked-down Content Security Policy |
| Fail-open on WASM failure | ✅ Implemented | Never blocks safe navigation |
| Scan timeout | ✅ Implemented | 1000ms timeout → allow navigation |
| History retention controls | ✅ Implemented | Configurable days & max entries |
| Privacy-respecting history stats | ✅ Implemented | Aggregated counts only |

### 3.6 Licensing & Monetization

| Feature | Status | Details |
|---------|--------|---------|
| Trial state | ✅ Implemented | Time-limited free trial |
| License activation | ✅ Implemented | Key-based activation |
| License expiry handling | ✅ Implemented | Warning banner, scanner lock |
| License regeneration | ✅ Implemented | Key regeneration flow |
| Product tier support | ✅ Implemented | Tier field in license data |
| Buy license link | ✅ Implemented | Opens pricing page |

---

## 4. Critical Gaps & Enhancements

### 4.1 🔴 CRITICAL: ML/AI Detection Models

**Current State:** Detection relies entirely on rule-based matching (16 rules in sample-rules.json). This is insufficient for zero-day phishing attacks that don't match known patterns.

**Recommended Enhancement:**

| Sub-feature | Description | Priority |
|-------------|-------------|----------|
| On-device ML inference | Integrate TensorFlow Lite / ONNX runtime in WASM for local ML inference | 🔴 Critical |
| Pre-trained phishing classifier | Train a lightweight model (Random Forest / XGBoost / small NN) on phishing URL features | 🔴 Critical |
| Feature extraction pipeline | Extract 50+ features: URL entropy, TLD age, path depth, special char ratio, etc. | 🔴 Critical |
| Model update mechanism | Download updated models via background service worker without extension update | 🔴 Critical |
| Confidence calibration | Platt scaling / isotonic regression for calibrated probability scores | 🟡 High |
| A/B testing framework | Compare rule-based vs ML-based detection accuracy in production | 🟡 High |

**Implementation Approach:**
```rust
// In pg-core (Rust):
// 1. Add ONNX Runtime bindings for WASM target
// 2. Load .onnx model file from extension assets
// 3. Extract features: URL length, entropy, digit ratio, path depth,
//    subdomain count, TLD presence, special char count, etc.
// 4. Run inference → get probability score
// 5. Combine with rule-based score via weighted ensemble
```

**Expected Impact:** Catches 40-60% more zero-day phishing URLs that don't match existing rules.

---

### 4.2 🔴 CRITICAL: Real-Time Threat Intelligence Feed

**Current State:** Rule packs are bundled with the extension. Updates require a full extension update.

**Recommended Enhancement:**

| Sub-feature | Description | Priority |
|-------------|-------------|----------|
| Threat feed API | REST endpoint for fetching latest threat indicators | 🔴 Critical |
| Incremental updates | Download only new/changed rules since last sync | 🔴 Critical |
| Feed verification | Cryptographic signature verification of feed data | 🔴 Critical |
| Feed caching | Local cache with configurable TTL | 🔴 Critical |
| Emergency blocklist | Immediate push for critical zero-day threats | 🔴 Critical |
| Feed health monitoring | Track last sync time, feed age, error rates | 🟡 High |
| Multiple feed sources | Primary + fallback feed endpoints | 🟡 High |

**Implementation Approach:**
```typescript
// In background service worker:
// 1. On startup + periodic interval (e.g., every 6 hours):
//    - Fetch threat feed from API
//    - Verify cryptographic signature
//    - Merge with existing rules
//    - Update WASM engine with new rules
// 2. On critical threat alert:
//    - Immediately fetch emergency blocklist
//    - Add to declarativeNetRequest rules
// 3. Fallback: Use bundled rules if feed unavailable
```

**Expected Impact:** Detection updates within hours instead of weeks (extension review cycles).

---

### 4.3 🔴 CRITICAL: Phishing URL Reporting & Community Database

**Current State:** No mechanism for users to report phishing URLs they encounter.

**Recommended Enhancement:**

| Sub-feature | Description | Priority |
|-------------|-------------|----------|
| One-click report button | Report phishing URL from warning page / popup / badge | 🔴 Critical |
| Anonymous reporting | No PII collected, IP anonymization | 🔴 Critical |
| Report verification pipeline | Automated verification before adding to threat feed | 🔴 Critical |
| Community reputation scores | Aggregate reports to build URL reputation | 🟡 High |
| Report status tracking | User can check status of their reports | 🟡 High |
| Incentive system | Reward users for verified reports (extended trial, badges) | 🟢 Medium |

**Implementation Approach:**
```typescript
// Report flow:
// 1. User clicks "Report Phishing" on warning page
// 2. Extension sends: URL hash, risk level, matched signals (no PII)
// 3. Backend API receives report, adds to verification queue
// 4. Automated verification: re-scan, cross-reference with other reports
// 5. If verified: add to threat feed, update all extensions
```

**Expected Impact:** Community-driven threat database that grows with user base.

---

### 4.4 🟡 HIGH: Heuristic & Behavioral Analysis

**Current State:** Detection is static (URL analysis only). No behavioral or content analysis.

**Recommended Enhancement:**

| Sub-feature | Description | Priority |
|-------------|-------------|----------|
| Page content analysis | Scan page DOM for login forms, credential fields | 🟡 High |
| Form action analysis | Check if form submits to different domain | 🟡 High |
| Certificate validation | Check TLS certificate validity, issuer reputation | 🟡 High |
| Redirect chain analysis | Follow redirects and check final destination | 🟡 High |
| JavaScript behavior analysis | Detect suspicious JS (keyloggers, form grabbers) | 🟡 High |
| Visual similarity detection | Compare page screenshot against known brand pages | 🟢 Medium |
| DOM fingerprinting | Detect iframes, popups, overlay patterns used in phishing | 🟢 Medium |

**Implementation Approach:**
```typescript
// In content script (Phase 3 or dedicated phase):
// 1. After page loads, analyze:
//    - All <form> elements: action URL vs page origin
//    - All <input type="password">: parent domain check
//    - All iframes: origin check
//    - Suspicious JS event listeners (oninput, onchange on password fields)
// 2. Send analysis results to background for scoring
// 3. If score exceeds threshold: show warning
```

**Expected Impact:** Catches phishing pages that use legitimate URLs but host malicious content.

---

### 4.5 🟡 HIGH: Advanced Anti-Evasion Techniques

**Current State:** Basic URL normalization but no advanced evasion detection.

**Recommended Enhancement:**

| Sub-feature | Description | Priority |
|-------------|-------------|----------|
| Homograph attack detection | Detect Cyrillic/Latin character substitutions | 🟡 High |
| Punycode abuse detection | Detect deceptive punycode domains | 🟡 High |
| URL shortener unwrapping | Expand shortened URLs before scanning | 🟡 High |
| Base64/encoded URL detection | Decode and scan obfuscated URLs | 🟡 High |
| Double-encoding detection | Detect and decode double-encoded URLs | 🟡 High |
| IP address URL detection | Flag URLs using raw IPs instead of domains | 🟡 High |
| Unusual port detection | Flag non-standard ports in URLs | 🟡 High |
| Subdomain squatting detection | Detect deceptive subdomain patterns | 🟡 High |

**Implementation Approach:**
```rust
// In pg-core (Rust):
// 1. Add homograph detection: Unicode normalization + confusable character mapping
// 2. Add punycode decoder: decode xn-- prefixes and compare visually
// 3. Add URL shortener database: expand known shorteners (bit.ly, tinyurl, etc.)
// 4. Add encoding detection: check for base64, hex, double-encoding patterns
// 5. Add IP detection: flag URLs where hostname is an IP address
// 6. Add subdomain analysis: detect brand names in subdomains
```

**Expected Impact:** Catches sophisticated phishing URLs that evade basic detection.

---

### 4.6 🟡 HIGH: Enterprise Dashboard & Reporting

**Current State:** No enterprise management capabilities.

**Recommended Enhancement:**

| Sub-feature | Description | Priority |
|-------------|-------------|----------|
| Admin dashboard | Web-based dashboard for enterprise admins | 🟡 High |
| Policy management | Centralized policy push to managed extensions | 🟡 High |
| Threat analytics | Aggregated threat data across organization | 🟡 High |
| User risk scoring | Track user interactions with phishing URLs | 🟡 High |
| Compliance reporting | Generate reports for SOC 2, ISO 27001, etc. | 🟡 High |
| SIEM integration | Export logs to Splunk, ELK, etc. | 🟡 High |
| Group-based policies | Different policies for different user groups | 🟡 High |
| Forced installation | Chrome Enterprise / GPO deployment support | 🟡 High |

**Implementation Approach:**
```typescript
// Enterprise features:
// 1. Extension reports anonymized threat data to enterprise API
// 2. Admin dashboard shows: threats blocked, user overrides, risk trends
// 3. Policy API: admin sets block threshold, allowed domains, etc.
// 4. Extension polls for policy updates on configurable interval
// 5. SIEM integration: structured log export (JSON, syslog)
```

**Expected Impact:** Opens B2B revenue stream, enterprise compliance market.

---

### 4.7 🟡 HIGH: Cross-Platform Sync

**Current State:** User rules, history, and settings are local-only (chrome.storage.local).

**Recommended Enhancement:**

| Sub-feature | Description | Priority |
|-------------|-------------|----------|
| Account system | Optional user account for sync | 🟡 High |
| Encrypted sync | End-to-end encrypted sync of user data | 🟡 High |
| User rules sync | Allow/block lists sync across devices | 🟡 High |
| Settings sync | Scanner config sync across devices | 🟡 High |
| History sync (optional) | Optional scan history sync | 🟢 Medium |
| Conflict resolution | Last-write-wins or merge strategy | 🟡 High |

**Implementation Approach:**
```typescript
// Sync flow:
// 1. User creates account (optional)
// 2. Extension encrypts user data with device key
// 3. Encrypted data synced via chrome.storage.sync or custom API
// 4. On new device: decrypt and apply
// 5. Conflict resolution: timestamp-based last-write-wins
```

**Expected Impact:** Improved user retention, cross-device consistency.

---

### 4.8 🟢 MEDIUM: Form Detection & Credential Protection

**Current State:** No form/credential protection.

**Recommended Enhancement:**

| Sub-feature | Description | Priority |
|-------------|-------------|----------|
| Login form detection | Detect login forms on suspicious pages | 🟢 Medium |
| Credential phishing warning | Warn before entering credentials on flagged pages | 🟢 Medium |
| Password field analysis | Check if password field submits to different origin | 🟢 Medium |
| Known credential check | Optional: check against known breach databases | 🟢 Medium |
| Auto-fill protection | Prevent password managers from auto-filling on phishing pages | 🟢 Medium |

---

### 4.9 🟢 MEDIUM: Download Scanning

**Current State:** No download protection.

**Recommended Enhancement:**

| Sub-feature | Description | Priority |
|-------------|-------------|----------|
| Download URL scanning | Scan download URLs before download starts | 🟢 Medium |
| File hash checking | Check downloaded file hashes against threat database | 🟢 Medium |
| Suspicious file warning | Warn on executable files from untrusted sources | 🟢 Medium |
| Safe download practice tips | Educate users on safe download practices | 🟢 Medium |

---

### 4.10 🟢 MEDIUM: Content Security Policy Scanner

**Current State:** No CSP analysis.

**Recommended Enhancement:**

| Sub-feature | Description | Priority |
|-------------|-------------|----------|
| CSP header analysis | Check page CSP headers for weaknesses | 🟢 Medium |
| Missing CSP warning | Warn pages without CSP headers | 🟢 Medium |
| CSP bypass detection | Detect common CSP bypass techniques | 🟢 Medium |
| Report-URI monitoring | Monitor CSP violation reports | 🟢 Medium |

---

## 5. Market-Ready Feature Roadmap

### Phase 1: Core Enhancement (Weeks 1-4)

| Feature | Effort | Impact | Dependencies |
|---------|--------|--------|-------------|
| ML/AI detection model integration | 3 weeks | 🔴 Critical | WASM ONNX runtime |
| Real-time threat feed | 2 weeks | 🔴 Critical | Backend API |
| Phishing URL reporting | 1 week | 🔴 Critical | Backend API |
| Homograph attack detection | 1 week | 🟡 High | pg-core enhancement |
| URL shortener unwrapping | 3 days | 🟡 High | pg-core enhancement |

### Phase 2: Enterprise Readiness (Weeks 5-8)

| Feature | Effort | Impact | Dependencies |
|---------|--------|--------|-------------|
| Enterprise admin dashboard | 4 weeks | 🟡 High | Backend team |
| Policy management API | 2 weeks | 🟡 High | Backend API |
| SIEM integration | 2 weeks | 🟡 High | Log format standardization |
| Group-based policies | 1 week | 🟡 High | Policy API |
| Forced installation support | 3 days | 🟡 High | Chrome Enterprise docs |

### Phase 3: User Experience (Weeks 9-12)

| Feature | Effort | Impact | Dependencies |
|---------|--------|--------|-------------|
| Cross-platform sync | 3 weeks | 🟡 High | Account system |
| Form detection & credential protection | 2 weeks | 🟢 Medium | Content script |
| Download scanning | 2 weeks | 🟢 Medium | Background worker |
| CSP scanner | 1 week | 🟢 Medium | Content script |
| Visual similarity detection | 3 weeks | 🟢 Medium | ML model |

### Phase 4: Polish & Scale (Weeks 13-16)

| Feature | Effort | Impact | Dependencies |
|---------|--------|--------|-------------|
| Performance optimization | 2 weeks | 🟡 High | Profiling data |
| Internationalization (i18n) | 2 weeks | 🟢 Medium | Translation files |
| Accessibility audit | 1 week | 🟢 Medium | WCAG guidelines |
| Browser store optimization | 1 week | 🟢 Medium | Store guidelines |
| Documentation & tutorials | 1 week | 🟢 Medium | All features |

---

## 6. Enterprise & Compliance Features

### 6.1 SOC 2 / ISO 27001 Readiness

| Requirement | Current Status | Gap | Effort |
|-------------|---------------|-----|--------|
| Data encryption at rest | ✅ chrome.storage.local is encrypted | None | — |
| Data encryption in transit | ✅ No network calls for detection | None | — |
| Audit logging | ⚠️ Basic override logging | Need structured audit trail | 1 week |
| Access controls | ⚠️ License-based | Need role-based access | 2 weeks |
| Incident response | ❌ Not implemented | Need automated response | 2 weeks |
| Vulnerability management | ⚠️ Manual updates | Need automated updates | 1 week |
| Business continuity | ⚠️ Fail-open implemented | Need documented DR plan | 3 days |

### 6.2 GDPR / CCPA Compliance

| Requirement | Current Status | Gap | Effort |
|-------------|---------------|-----|--------|
| Data minimization | ✅ No PII collected | None | — |
| Purpose limitation | ✅ Detection only | None | — |
| User consent | ⚠️ Implied by installation | Need explicit consent flow | 1 week |
| Data portability | ❌ Not implemented | Need export functionality | 3 days |
| Right to deletion | ❌ Not implemented | Need data deletion flow | 3 days |
| Privacy policy | ✅ SECURITY.md exists | Need in-extension display | 1 day |

### 6.3 Chrome Enterprise Readiness

| Requirement | Current Status | Gap | Effort |
|-------------|---------------|-----|--------|
| Forced installation via GPO | ❌ Not implemented | Need enterprise store listing | 1 week |
| Policy-driven configuration | ❌ Not implemented | Need chrome.storage.managed | 1 week |
| Extension reporting | ❌ Not implemented | Need chrome.reporting API | 1 week |
| Offline mode | ✅ Works offline | None | — |
| Silent installation | ❌ Not implemented | Need MSI/ADMX packaging | 2 weeks |

---

## 7. Performance & Scalability

### 7.1 Current Performance Metrics

| Metric | Current Value | Target | Status |
|--------|--------------|--------|--------|
| Content script init (Phase 1+2) | <50ms | <30ms | ✅ Good |
| Badge injection per link | <1ms | <0.5ms | ✅ Good |
| Single URL scan (WASM) | <50ms | <30ms | ⚠️ Needs optimization |
| Batch scan (50 URLs) | <150ms | <100ms | ⚠️ Needs optimization |
| Memory usage (content script) | ~5MB | <3MB | ⚠️ Needs optimization |
| Memory usage (background) | ~15MB | <10MB | ⚠️ Needs optimization |
| Extension startup time | <500ms | <200ms | ⚠️ Needs optimization |
| Warning page load | <100ms | <50ms | ✅ Good |

### 7.2 Performance Optimization Recommendations

| Optimization | Expected Gain | Effort | Priority |
|-------------|--------------|--------|----------|
| WASM core lazy loading | 300ms faster startup | 2 days | 🟡 High |
| Rule pack pre-compilation | 2x faster scanning | 1 week | 🟡 High |
| Shared memory for batch scan | 50% less memory | 2 weeks | 🟡 High |
| DOM scanner selector optimization | 30% less CPU | 2 days | 🟢 Medium |
| Debounce tuning per platform | 20% fewer scans | 3 days | 🟢 Medium |
| Badge DOM pooling | 50% less DOM operations | 3 days | 🟢 Medium |
| Message compression | 40% less message size | 2 days | 🟢 Medium |

---

## 8. User Experience Enhancements

### 8.1 Current UX Assessment

| Aspect | Rating | Notes |
|--------|--------|-------|
| Installation experience | ⭐⭐⭐ | No onboarding tour |
| First-run experience | ⭐⭐ | No setup wizard |
| Warning page clarity | ⭐⭐⭐⭐ | Clear risk levels, reasons |
| Badge visibility | ⭐⭐⭐⭐ | Shield icon, colour-coded |
| Settings page | ⭐⭐⭐ | Functional but basic |
| Popup | ⭐⭐⭐ | License-gated, scanner included |
| Accessibility | ⭐⭐⭐⭐ | ARIA labels, keyboard nav, screen reader |
| Mobile support | ❌ | No mobile browser support |

### 8.2 UX Enhancement Recommendations

| Enhancement | Description | Priority |
|-------------|-------------|----------|
| Onboarding tour | Step-by-step guide on first install | 🟡 High |
| Setup wizard | Configure scan sensitivity, trusted domains | 🟡 High |
| Dark mode | Support system dark mode | 🟢 Medium |
| Custom badge position | User-configurable badge position (left/right of link) | 🟢 Medium |
| Whitelist/blacklist import/export | Bulk domain list management | 🟢 Medium |
| Weekly security report | Summary of blocked threats | 🟢 Medium |
| Educational tooltips | Explain why a URL was flagged | 🟢 Medium |
| Gamification | Achievement badges for safe browsing | 🟢 Medium |
| Mobile browser support | Safari iOS, Firefox Android, Kiwi Browser | 🟡 High |

---

## 9. Security Hardening

### 9.1 Current Security Posture

| Aspect | Status | Notes |
|--------|--------|-------|
| WASM sandboxing | ✅ | WASM runs in sandboxed environment |
| CSP on extension pages | ✅ | Locked-down CSP |
| Input validation | ✅ | URL length, format validation |
| Message validation | ✅ | Typed messages with versioning |
| DOM isolation | ✅ | Shadow DOM for all injected elements |
| XSS prevention | ✅ | HTML escaping in all dynamic content |
| Storage encryption | ⚠️ | chrome.storage is encrypted by browser |
| Code signing | ⚠️ | Extension signed by browser store |

### 9.2 Security Enhancement Recommendations

| Enhancement | Description | Priority |
|-------------|-------------|----------|
| Subresource integrity | Verify WASM binary integrity via SRI hashes | 🔴 Critical |
| Code obfuscation | Obfuscate detection logic to prevent reverse engineering | 🟡 High |
| Anti-tampering | Detect if extension files have been modified | 🟡 High |
| Secure storage for tokens | Use chrome.storage.session for override tokens | 🟡 High |
| Rate limiting | Prevent brute-force override attempts | 🟡 High |
| Content script hardening | Use `run_at: document_start` for earlier injection | 🟢 Medium |
| Manifest V3 compliance audit | Ensure full MV3 compliance | 🟢 Medium |
| Third-party dependency audit | Regular CVE scanning of dependencies | 🟢 Medium |

---

## 10. Testing & Quality Assurance

### 10.1 Current Test Coverage

| Test Type | Coverage | Notes |
|-----------|----------|-------|
| Unit tests (TypeScript) | ⚠️ Partial | Some modules have tests |
| Unit tests (Rust) | ⚠️ Partial | pg-core has some tests |
| Integration tests | ⚠️ Partial | E2E tests exist |
| Performance tests | ✅ | Performance marks in code |
| Cross-browser tests | ⚠️ Manual | Chrome, Firefox, Edge tested manually |
| Security tests | ❌ | No dedicated security tests |
| Accessibility tests | ❌ | No automated a11y tests |
| Regression tests | ⚠️ Partial | Some regression scenarios |

### 10.2 Testing Enhancement Recommendations

| Enhancement | Description | Priority |
|-------------|-------------|----------|
| Comprehensive unit test suite | 90%+ code coverage for all TypeScript and Rust modules | 🔴 Critical |
| Integration test suite | End-to-end tests for the full detection pipeline | 🔴 Critical |
| Cross-browser CI pipeline | Automated testing on Chrome, Firefox, Edge, Brave | 🟡 High |
| Performance regression tests | Automated performance benchmarks in CI | 🟡 High |
| Security penetration tests | Regular security audits and pentesting | 🟡 High |
| Accessibility test suite | Automated WCAG 2.1 AA compliance testing | 🟢 Medium |
| Fuzz testing for URL parser | Fuzz the WASM URL parser with malformed inputs | 🟢 Medium |
| Load testing | Test with 1000+ links on a single page | 🟢 Medium |
| Mutation testing | Ensure tests catch code mutations | 🟢 Medium |

### 10.3 Recommended Test Infrastructure

| Component | Tool | Purpose |
|-----------|------|---------|
| TypeScript unit tests | Vitest + @testing-library | Content script, popup, warning page |
| Rust unit tests | cargo test | pg-core, pg-rules, pg-url |
| Integration tests | Playwright | Full pipeline: content → background → WASM |
| Performance tests | Lighthouse CI + custom benchmarks | Bundle size, init time, scan time |
| Cross-browser tests | BrowserStack / Sauce Labs | Automated cross-browser matrix |
| Security tests | OWASP ZAP + custom fuzzer | URL parser, message handling, storage |
| Accessibility tests | axe-core + Lighthouse a11y | Warning page, popup, settings |

---

## 11. Monetization & Licensing

### 11.1 Current Licensing Model

| Feature | Current State | Recommendation |
|---------|--------------|----------------|
| Trial period | ✅ Implemented | Keep as-is (time-limited) |
| License activation | ✅ Implemented | Keep as-is |
| Product tiers | ✅ Tier field exists | Expand to Free/Pro/Enterprise |
| Buy license link | ✅ Implemented | Keep as-is |

### 11.2 Recommended Pricing Tiers

| Tier | Price | Features | Target |
|------|-------|----------|--------|
| **Free** | $0 | Basic detection, 16 rules, manual scanning, limited history (7 days) | Individual users |
| **Pro** | $3.99/mo | ML detection, real-time feed, URL reporting, cross-device sync, unlimited history, custom rules | Power users |
| **Enterprise** | $5/user/mo | All Pro features + admin dashboard, policy management, SIEM integration, forced deployment, compliance reporting, dedicated support | Organizations |

### 11.3 Additional Revenue Streams

| Stream | Description | Priority |
|--------|-------------|----------|
| Threat intelligence API | Sell anonymized threat data to security vendors | 🟡 High |
| White-label licensing | License the detection engine to other security products | 🟡 High |
| Managed security service | Full-service phishing protection for SMBs | 🟢 Medium |
| API access for developers | REST API for URL scanning (developer tier) | 🟢 Medium |

---

## 12. Implementation Priority Matrix

### 12.1 Priority vs. Effort Matrix

```
                    HIGH IMPACT                    LOWER IMPACT
                    ──────────────────────────────────────────
              │  🔴 ML Detection        │  🟢 Form Protection
    LOW       │  🔴 Threat Feed         │  🟢 Download Scanning
    EFFORT    │  🔴 URL Reporting       │  🟢 CSP Scanner
              │  🟡 Homograph Detection │  🟢 Dark Mode
              │  🟡 URL Shortener       │
              │─────────────────────────│──────────────────────────
              │  🟡 Enterprise Dashboard│  🟢 Visual Similarity
    HIGH      │  🟡 Cross-Device Sync   │  🟢 Gamification
    EFFORT    │  🟡 SIEM Integration    │  🟢 Mobile Support
              │  🟡 Policy Management   │  🟢 i18n
              │  🟡 Performance Opt.    │
```

### 12.2 Recommended Implementation Order

| Order | Feature | Phase | Rationale |
|-------|---------|-------|-----------|
| 1 | ML/AI detection model | Phase 1 | Highest impact on detection accuracy |
| 2 | Real-time threat feed | Phase 1 | Keeps detection current without updates |
| 3 | Phishing URL reporting | Phase 1 | Community-driven threat database |
| 4 | Homograph attack detection | Phase 1 | Catches sophisticated evasion |
| 5 | URL shortener unwrapping | Phase 1 | Expands hidden malicious URLs |
| 6 | Enterprise admin dashboard | Phase 2 | Opens B2B revenue stream |
| 7 | Policy management API | Phase 2 | Enterprise deployment enabler |
| 8 | SIEM integration | Phase 2 | Enterprise compliance requirement |
| 9 | Cross-platform sync | Phase 3 | User retention improvement |
| 10 | Form detection & credential protection | Phase 3 | Additional security layer |
| 11 | Download scanning | Phase 3 | Expanded threat coverage |
| 12 | Performance optimization | Phase 4 | Continuous improvement |
| 13 | Internationalization | Phase 4 | Global market expansion |
| 14 | Mobile browser support | Phase 4 | Platform expansion |

### 12.3 Quick Wins (Implement in < 1 week each)

| Feature | Effort | Impact | Notes |
|---------|--------|--------|-------|
| URL shortener unwrapping | 3 days | 🟡 High | Add to pg-core URL processing |
| Homograph attack detection | 5 days | 🟡 High | Unicode normalization + confusable mapping |
| Phishing URL reporting (UI only) | 3 days | 🟡 High | Add report button to warning page |
| Dark mode support | 2 days | 🟢 Medium | CSS media query + theme toggle |
| CSP scanner (basic) | 3 days | 🟢 Medium | Check headers, warn if missing |
| Whitelist/blacklist import/export | 2 days | 🟢 Medium | JSON file import/export in settings |

---

## Appendix A: Current Codebase Health Metrics

| Metric | Value | Target | Status |
|--------|-------|--------|--------|
| Total TypeScript files | ~150 | — | — |
| Total Rust files | ~80 | — | — |
| Lines of code (TypeScript) | ~25,000 | — | — |
| Lines of code (Rust) | ~15,000 | — | — |
| Test coverage (TypeScript) | ~40% | >90% | ⚠️ Needs work |
| Test coverage (Rust) | ~50% | >90% | ⚠️ Needs work |
| Bundle size (extension) | ~2MB | <1MB | ⚠️ Needs optimization |
| WASM binary size | ~500KB | <300KB | ⚠️ Needs optimization |
| Number of dependencies | ~50 | <30 | ⚠️ Needs audit |
| Accessibility score | ~85% | 100% | ⚠️ Needs work |

## Appendix B: Competitive Analysis

| Feature | PhishGuard | PhishTector | Netcraft | OpenPhish | uBlock Origin |
|---------|-----------|-------------|----------|-----------|---------------|
| Local WASM detection | ✅ | ❌ | ❌ | ❌ | ❌ |
| Real-time badge injection | ✅ | ✅ | ❌ | ❌ | ❌ |
| Pre-click blocking | ✅ | ✅ | ✅ | ❌ | ❌ |
| Social platform support | ✅ | ⚠️ Partial | ❌ | ❌ | ❌ |
| ML/AI detection | ❌ | ✅ | ✅ | ✅ | ❌ |
| Threat intelligence feed | ❌ | ✅ | ✅ | ✅ | ❌ |
| URL reporting | ❌ | ✅ | ✅ | ✅ | ❌ |
| Enterprise dashboard | ❌ | ✅ | ✅ | ❌ | ❌ |
| Cross-device sync | ❌ | ✅ | ❌ | ❌ | ❌ |
| Privacy-first (no network) | ✅ | ❌ | ❌ | ❌ | ✅ |
| Open source | ✅ | ❌ | ❌ | ❌ | ✅ |
| Free tier | ✅ | ❌ | ❌ | ❌ | ✅ |

## Appendix C: Glossary

| Term | Definition |
|------|------------|
| WASM | WebAssembly — binary instruction format for in-browser high-performance code |
| ML/AI | Machine Learning / Artificial Intelligence |
| ONNX | Open Neural Network Exchange — open format for ML models |
| SIEM | Security Information and Event Management |
| GPO | Group Policy Object — Windows enterprise configuration |
| CSP | Content Security Policy — HTTP header for XSS prevention |
| SRI | Subresource Integrity — browser security feature for verifying fetched resources |
| TLD | Top-Level Domain (e.g., .com, .org, .io) |
| Homograph Attack | Using visually similar characters from different scripts (e.g., Cyrillic 'а' vs Latin 'a') |
| Punycode | Encoding for representing Unicode characters in domain names (xn-- prefix) |
| rAF | requestAnimationFrame — browser API for scheduling visual updates |
| MV3 | Manifest V3 — latest Chrome extension manifest specification |

---

*This document is a living roadmap. Update it as features are implemented, market conditions change, or new threats emerge. Last updated: 2 May 2026.*
