# QUERY_ALL_PACKAGES Permission Justification

> **Date:** 2026-05-07
> **App:** PhishGuard — On-Device Phishing URL Detection & Blocking
> **Package:** `com.phishguard`
> **Agent:** AGENT_ANDROID — Sprint 8, Task 8.6 (P25, P26)

---

## 1. Overview

PhishGuard requests the `QUERY_ALL_PACKAGES` permission to perform essential on-device security functions. This document provides the detailed justification required for Google Play Store compliance.

**Permission Declaration:**
```xml
<uses-permission android:name="android.permission.QUERY_ALL_PACKAGES"
    android:usesPermissionFlags="neverForLocation" />
```

---

## 2. Core Security Justification

PhishGuard requires broad package visibility for the following essential security functions that **cannot be achieved without `QUERY_ALL_PACKAGES`**:

### 2.1 Browser Detection & Protection (P8)

**Purpose:** Detect installed browsers to apply browser-specific VPN interception rules.

**How it works:**
- The app maintains a list of known browser package names (Chrome, Firefox, Samsung Internet, Brave, Opera, Edge, Vivaldi, DuckDuckGo, etc.)
- On startup, `BrowserAppDetector.getInstalledBrowsers()` calls `PackageManager.getPackageInfo()` for each known browser
- Installed browsers receive tailored VPN interception rules:
  - **Chrome/Chromium:** QUIC blocking (UDP 443), DoH blocking (Cloudflare/Google IPs), speculative preconnect handling
  - **Firefox:** DoH blocking (Cloudflare IPs), HTTPS-only mode handling
  - **Samsung Internet:** Samsung DNS handling, Samsung QUIC handling
  - **Brave:** Shield compatibility, HTTPS upgrading
  - **WebView:** App-level interception

**Why `QUERY_ALL_PACKAGES` is required:**
- Without broad package visibility, the app cannot determine which browsers are installed
- Each browser has unique networking behaviors that require specific blocking rules
- Missing a browser means its traffic may bypass phishing protection
- `PackageManager.getPackageInfo()` with specific package names requires `QUERY_ALL_PACKAGES` on Android 11+ for non-default visible packages

**Files using this functionality:**
- `BrowserProfile.kt` — `isInstalled()` method using `PackageManager.getPackageInfo()`
- `BrowserAppDetector.kt` — `getInstalledBrowsers()` iterating known browser packages
- `VpnSplitTunnelManager.kt` — Browser-specific split-tunneling configuration

### 2.2 Notification Source Identification (P7)

**Purpose:** Identify which app posted a notification containing a potential phishing URL.

**How it works:**
- When `NotificationListenerService` receives a notification, it extracts the sender app's package name
- The package name is used to determine the context of the URL (messaging app, email client, social media)
- Context-aware phishing detection adjusts warning severity based on the source

**Why `QUERY_ALL_PACKAGES` is required:**
- Notifications can come from any installed app
- The app must be able to identify the source of every notification to provide context-aware warnings
- Without broad visibility, notifications from unknown apps cannot be properly evaluated

**Files using this functionality:**
- `NotificationListenerService.kt` — Source app identification
- `NotificationTapInterceptor.kt` — Context-aware interception

### 2.3 Accessibility Service Targeting (P22)

**Purpose:** Detect which apps are in the foreground to apply appropriate URL scanning rules.

**How it works:**
- `ScreenMonitorAccessibilityService` monitors screen content for URLs
- The service identifies the foreground app package to:
  - Exclude sensitive apps (banking, password managers) from screen monitoring
  - Prevent infinite loop by excluding the app's own UI
  - Apply app-specific scanning rules

**Why `QUERY_ALL_PACKAGES` is required:**
- The foreground app can be any installed application
- The service must identify the foreground app to apply exclusion rules
- Without broad visibility, sensitive apps cannot be excluded from monitoring

**Files using this functionality:**
- `ScreenMonitorAccessibilityService.kt` — Foreground app detection
- `PreClickShield.kt` — App-specific pre-click blocking rules

### 2.4 VPN Split-Tunneling (P2)

**Purpose:** Route only browser traffic through the VPN for URL blocking.

**How it works:**
- `VpnSplitTunnelManager` configures the VPN to route traffic only from browser apps
- Non-browser apps bypass the VPN to minimize battery impact and avoid interference
- The VPN builder uses `addAllowedApplication()` for detected browser packages

**Why `QUERY_ALL_PACKAGES` is required:**
- The VPN must know which packages are browser apps to configure split-tunneling
- Without broad visibility, non-browser traffic would be routed through the VPN unnecessarily
- This would increase battery drain and potentially interfere with non-browser apps

**Files using this functionality:**
- `VpnSplitTunnelManager.kt` — Browser app detection for split-tunneling
- `VpnConflictDetector.kt` — Corporate VPN conflict detection

---

## 3. Privacy Safeguards

| Safeguard | Implementation |
|-----------|---------------|
| **No data collection** | Package names are used only for in-memory detection logic. No app usage data is collected, stored, or transmitted. |
| **No persistence** | No package information is logged or persisted to database or shared preferences. |
| **100% offline** | All processing is performed on-device. No data leaves the device. |
| **No tracking** | Package visibility is not used for advertising, analytics, or tracking purposes. |
| **No telemetry** | The app contains no telemetry, analytics, or crash-reporting SDKs. |
| **Limited scope** | Package names are only used to determine which security rules to apply. The actual content of other apps is never inspected beyond URL pattern matching. |

---

## 4. Alternative Approaches Considered

| Approach | Limitation |
|----------|------------|
| `<queries>` element with specific packages | Requires knowing all possible browser packages at compile time. New browsers or custom forks would be missed, creating security gaps. |
| `PackageManager.queryIntentActivities()` for browser category | Only detects apps that declare `BROWSABLE` category. Some browsers (e.g., WebView-based) may not declare this. Also misses notification sources. |
| No package visibility (default behavior) | Cannot detect installed browsers, identify notification sources, or configure split-tunneling. Core security functionality would be severely degraded. |

---

## 5. Play Store Compliance Checklist

- [x] Permission is declared with `android:usesPermissionFlags="neverForLocation"`
- [x] Core security functionality is clearly documented
- [x] Privacy safeguards are implemented and documented
- [x] No advertising, analytics, or tracking use
- [x] All processing is 100% offline
- [x] User data is never collected or transmitted
- [x] Permission is explained in onboarding flow (see `OnboardingFlow.kt`)
- [x] Privacy policy is available in-app (see `PrivacyPolicyActivity.kt`)

---

## 6. Related Files

| File | Purpose |
|------|---------|
| `BrowserProfile.kt` | Browser detection using `PackageManager.getPackageInfo()` |
| `BrowserAppDetector.kt` | Installed browser enumeration |
| `VpnSplitTunnelManager.kt` | VPN split-tunneling configuration |
| `VpnConflictDetector.kt` | Corporate VPN conflict detection |
| `NotificationListenerService.kt` | Notification source identification |
| `ScreenMonitorAccessibilityService.kt` | Foreground app detection for accessibility |
| `PreClickShield.kt` | App-specific pre-click blocking |
| `AndroidManifest.xml` | Permission declaration with justification |
| `PhishGuardApp.kt` | Application class with visibility justification |
| `OnboardingFlow.kt` | User-facing permission explanation |
| `PrivacyPolicyActivity.kt` | Privacy policy display |

---

*End of QUERY_ALL_PACKAGES Justification Document*
