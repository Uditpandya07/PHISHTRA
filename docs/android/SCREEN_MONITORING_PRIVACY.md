# Screen Monitoring Privacy Safeguards

**Document:** `docs/android/SCREEN_MONITORING_PRIVACY.md`
**Version:** 1.0
**Date:** May 4, 2026
**Owner:** AGENT_ANDROID
**Sprint:** S15-T7

---

## 1. Purpose

This document describes the privacy safeguards implemented for the Android Screen Monitoring feature (Accessibility Service). It covers how screen content is processed, what data is extracted, what is never stored, and how user privacy is protected at every step.

---

## 2. Privacy Architecture

```
[Screen content] → [AccessibilityService]
    ↓
[AccessibilityNodeParser] — extracts text from visible UI nodes
    ↓
[ScreenUrlExtractor] — extracts only URL patterns from text
    ↓ (non-URL text immediately discarded)
[UrlPositionTracker] — tracks URL bounding boxes (in-memory only)
    ↓
[ScreenUrlBatchCollector] — batches URLs for scanning
    ↓
[ScannerService.scanBatch()] — local scan via JNI (no network)
    ↓
[RiskDecision] — stored in local history (URL + risk level only)
```

### Key Privacy Properties

| Property | Implementation |
|---|---|
| **No disk storage of screen text** | Screen text is processed entirely in memory. Never written to database, shared preferences, or files. |
| **URL-only extraction** | Only patterns matching URI regex are extracted. All non-URL text is immediately discarded. |
| **In-memory processing** | Extracted URLs and their screen positions are held in memory only during the scan window. Cleared immediately after scan result is received. |
| **No network transmission** | All scanning is performed locally via JNI bridge to `pg-core`. No data leaves the device. |
| **Sensitive app exclusion** | Banking, payment, and password manager apps are automatically excluded from monitoring. |
| **Incognito mode detection** | Monitoring pauses when browser incognito/private tabs are detected. |
| **Screenshot protection** | Screen content is not processed during screenshot capture. |

---

## 3. Privacy Safeguards Implementation

### 3.1 In-Memory-Only Processing

**File:** `ScreenContentPrivacyManager.kt`

- Screen text extracted from `AccessibilityNodeInfo` is stored in memory-only data structures.
- No screen text is ever written to:
  - Room database
  - SharedPreferences
  - File system
  - Logcat (in release builds)
- Memory is scrubbed immediately after URL extraction completes.

### 3.2 Memory Scrubbing

**File:** `ScreenContentPrivacyManager.kt`

- After URL extraction, all non-URL text is immediately discarded.
- After scan result is received, extracted URLs and their metadata are cleared from memory.
- The `scrubMemory()` method explicitly nullifies references and calls `System.gc()` hint.

### 3.3 Sensitive App Exclusion

**File:** `SensitiveAppDetector.kt`

- Apps matching sensitive categories are auto-excluded:
  - Banking apps (e.g., "bank", "pay", "finance" in package name or label)
  - Payment apps (e.g., "wallet", "payment", "upi")
  - Password managers (e.g., "password", "vault", "keychain")
  - Health apps (e.g., "health", "medical", "patient")
- Exclusion is applied before any screen content is processed.
- User is notified when an app is auto-excluded.
- User can override exclusion manually (with warning).

### 3.4 URL-Only Extraction Guarantee

**File:** `ScreenUrlExtractor.kt`

- Only patterns matching URI regex are extracted from screen text.
- Regex is designed to match:
  - `https://...` URLs
  - `http://...` URLs
  - URLs without scheme (prefixed with `www.`)
  - Shortened URLs
- All non-matching text is immediately discarded.
- Verification: unit tests assert that non-URL text is never present in extraction output.

### 3.5 Audit Logging

**File:** `ScreenContentPrivacyManager.kt`

- Audit log records only metadata, never content:
  - When monitoring starts/stops
  - Which apps are monitored (package names only)
  - How many URLs were scanned
  - How many threats were found
  - When memory is scrubbed
- Audit log does NOT contain:
  - Screen text content
  - Extracted URLs (raw)
  - Notification content
  - User input

### 3.6 Privacy Indicator (Persistent Notification)

**File:** `PauseMonitoringNotificationManager.kt`

- Persistent notification shown when Accessibility Service is active:
  - Title: "Screen Monitoring Active"
  - Body: "Monitoring X apps for phishing URLs"
  - Actions: Pause/Resume monitoring
- Notification is removed when monitoring is paused or stopped.
- Notification channel: "Screen Monitoring" (low priority, silent).

### 3.7 Incognito Mode Detection

**File:** `ScreenContentPrivacyManager.kt`

- Detects when browser is in incognito/private browsing mode.
- Pauses monitoring during incognito mode.
- Resumes monitoring when incognito mode ends.
- Detection method: checks for incognito-specific window flags or package state.

### 3.8 Screenshot Protection

**File:** `ScreenContentPrivacyManager.kt`

- Detects when a screenshot is being taken.
- Does not process screen content during screenshot capture.
- Resumes normal processing after screenshot is complete.

---

## 4. Data Retention

### Scan Results

- Scan results from screen monitoring are stored in the same history table as manual scans.
- Same retention policy applies: configurable 1-90 days.
- Stored data: URL (truncated/redacted), risk level, timestamp, matched signals.
- NOT stored: screen text, notification content, app-specific content.

### Audit Log

- Audit log entries are stored in a separate table.
- Retention: 30 days (fixed).
- Stored data: event type, timestamp, app package name (for app events), numeric counts.
- NOT stored: screen text, URLs, notification content.

---

## 5. Google Play Compliance

### Accessibility Service Policy

The Accessibility Service is used **only** for phishing detection, which is a permitted use under Google Play's Accessibility Service policy:

- **Purpose:** Detect and warn about phishing URLs in real-time.
- **Not used for:** Ad blocking, automation, data collection, or any other purpose.
- **Disclosure:** Clearly documented in the app's Play Store description and privacy policy.
- **User control:** Users can disable monitoring for any app at any time.
- **Sensitive apps:** Banking, payment, and password manager apps are auto-excluded.

### Permissions Policy

| Permission | Purpose | Justification |
|---|---|---|
| `BIND_ACCESSIBILITY_SERVICE` | Screen content monitoring | Required to read visible text from other apps' UI |
| `SYSTEM_ALERT_WINDOW` | Threat badge overlay | Required to display badges over other apps |
| `POST_NOTIFICATIONS` | Warning notifications | Required to notify users of detected threats |

---

## 6. Privacy Review Checklist

- [x] Screen text is never written to disk
- [x] Non-URL text is immediately discarded from memory
- [x] Sensitive apps are automatically excluded from monitoring
- [x] Persistent notification shows when Accessibility Service is active
- [x] Incognito mode pauses monitoring
- [x] Screenshot capture pauses processing
- [x] Audit log contains no screen content or URLs
- [x] All scanning is performed locally (no network)
- [x] User can disable monitoring for any app
- [x] User can pause monitoring at any time
- [x] Google Play Accessibility Service policy requirements are met
- [x] Privacy policy accurately describes data handling

---

## 7. Related Documents

| Document | Location |
|---|---|
| Screen Monitoring Performance Report | `docs/android/SCREEN_MONITORING_PERFORMANCE.md` |
| Privacy Engineering Rules | `docs/PRIVACY_ENGINEERING_RULES.md` |
| Privacy Model | `docs/PRIVACY_MODEL.md` |
| Android Implementation Plan | `docs/android-implementation.md` |
