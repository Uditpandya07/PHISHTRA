# End-to-End Test Scenarios — Android Proactive Features

**Version:** 1.0  
**Date:** May 4, 2026  
**Owner:** AGENT_ANDROID (Sprint 18)

---

## Overview

This document defines 7 end-to-end test scenarios covering all proactive features working together. Each scenario simulates a real-world usage pattern and verifies that the complete protection system works as expected.

---

## Scenario 1: WhatsApp Notification with Phishing URL

**Description:** User receives a WhatsApp notification containing a phishing URL. The notification listener extracts the URL, posts a pre-open warning, and when the user taps the notification, a blocked URL overlay appears.

**Preconditions:**
- Notification listener permission granted
- WhatsApp notifications enabled in notification app config
- Device has WhatsApp installed (or mock notification sender)

**Steps:**
1. Send a mock WhatsApp notification containing a phishing URL (e.g., `http://phishing.example.com/login`)
2. Verify notification listener extracts the URL from the notification body
3. Verify pre-open warning notification appears within 1 second
4. Verify warning notification shows: "⚠️ Phishing URL in WhatsApp"
5. Verify warning notification body contains the sender name and domain
6. Tap the warning notification
7. Verify blocked URL overlay appears with "Dangerous URL Blocked" heading
8. Verify overlay shows sender name and app name
9. Verify "Continue Anyway" button is disabled initially
10. Check the "I understand the risks" checkbox
11. Verify 5-second cooldown countdown appears
12. After cooldown, verify "Continue Anyway" button is enabled
13. Tap "Go Back" — verify overlay dismisses and user returns to previous screen

**Expected Result:** URL is detected, warning is posted, and blocked URL overlay prevents opening the URL without explicit override.

---

## Scenario 2: WhatsApp Chat with Phishing URL (Accessibility Service)

**Description:** User opens WhatsApp and sees a phishing URL in a chat. The Accessibility Service detects the URL on screen and displays a threat badge next to it.

**Preconditions:**
- Accessibility Service permission granted
- Overlay (SYSTEM_ALERT_WINDOW) permission granted
- WhatsApp is not in the sensitive apps exclusion list
- Screen monitoring is enabled for WhatsApp

**Steps:**
1. Open WhatsApp and navigate to a chat containing a phishing URL
2. Verify Accessibility Service detects the screen content change
3. Verify URL is extracted from the screen text within 5ms
4. Verify threat badge appears next to the URL within 500ms
5. Verify badge shows red shield icon for HIGH/CRITICAL risk
6. Tap the badge
7. Verify compact threat summary popup appears
8. Verify popup shows risk level, domain, and explanation summary
9. Tap "View Details" — verify ResultScreen opens with full scan details
10. Navigate back to WhatsApp
11. Verify badge is still visible next to the URL
12. Scroll the chat — verify badge follows the URL position
13. Navigate away from WhatsApp — verify badges are removed

**Expected Result:** URL is detected on screen, threat badge appears, and tapping the badge shows threat summary.

---

## Scenario 3: Browser Navigation to Phishing URL (VPN)

**Description:** User opens a browser and navigates to a phishing URL. The VPN service intercepts the DNS query and blocks the domain before the page loads.

**Preconditions:**
- VPN permission granted
- VPN service is active
- Browser app is included in VPN split-tunneling
- Phishing domain is in the blocklist

**Steps:**
1. Open Chrome browser
2. Navigate to a known phishing URL (e.g., `http://phishing.example.com/login`)
3. Verify VPN intercepts the DNS query
4. Verify domain is checked against blocklist
5. Verify DNS response returns NXDOMAIN (or loopback address)
6. Verify browser shows "This site can't be reached" or similar error
7. Verify the page does NOT load
8. Verify VPN block event is logged in threat history
9. Open PhishGuard threat dashboard
10. Verify the blocked domain appears in the threat timeline with source "VPN" and action "Blocked"

**Expected Result:** Phishing URL is blocked before the page loads, and the block event is recorded in the threat dashboard.

---

## Scenario 4: Clipboard Copy of Phishing URL

**Description:** User copies a phishing URL from any app. The clipboard monitor detects the URL, scans it, and shows a warning notification.

**Preconditions:**
- Clipboard monitoring is enabled in Settings
- Notification permission granted

**Steps:**
1. Copy a phishing URL to the clipboard (e.g., `http://phishing.example.com/login`)
2. Verify clipboard monitor detects the clipboard change within 500ms
3. Verify URL is extracted and validated
4. Verify URL is scanned via ScannerService
5. Verify warning notification appears for HIGH/CRITICAL risk
6. Verify notification shows: "⚠️ Dangerous URL copied to clipboard"
7. Tap the notification
8. Verify ResultScreen opens with full scan details
9. Copy a safe URL (e.g., `https://www.google.com`)
10. Verify no notification appears for SAFE/LOW risk
11. Copy non-URL text (e.g., "Hello world")
12. Verify no notification appears (silently ignored)

**Expected Result:** Phishing URLs copied to clipboard trigger warning notifications; safe URLs and non-URL content are silently ignored.

---

## Scenario 5: Share URL from Browser to PhishGuard

**Description:** User shares a phishing URL from a browser to PhishGuard via the Android share sheet. The share target scanner detects the URL and shows a bottom sheet result.

**Preconditions:**
- PhishGuard is installed and registered as a share target

**Steps:**
1. Open Chrome browser and navigate to any page
2. Tap the share button in Chrome
3. Select PhishGuard from the share sheet
4. Verify ShareTargetActivity opens
5. Verify URL is extracted from the shared text
6. Verify URL is scanned via ScannerService
7. Verify bottom sheet result appears with risk level badge
8. Verify bottom sheet shows domain, explanation summary, and action buttons
9. Tap "View Details" — verify ResultScreen opens
10. Navigate back and tap "Allow Domain" — verify domain is added to allowlist
11. Share a non-URL text (e.g., "Check this out!")
12. Verify appropriate error message: "No URL found in shared text"

**Expected Result:** Shared URLs are scanned and results displayed in a bottom sheet; non-URL text shows appropriate error.

---

## Scenario 6: QR Code with Phishing URL

**Description:** User scans a QR code containing a phishing URL. The QR scanner detects the URL, scans it, and shows a result overlay on the camera preview.

**Preconditions:**
- Camera permission granted
- QR scanner is accessible

**Steps:**
1. Open PhishGuard QR scanner
2. Point camera at a QR code containing a phishing URL
3. Verify QR code is decoded locally (no network request)
4. Verify URL is extracted and scanned
5. Verify result overlay appears on camera preview
6. Verify overlay shows red border + warning icon for HIGH/CRITICAL risk
7. Verify overlay shows domain and explanation summary
8. Tap the overlay — verify ResultScreen opens with full scan details
9. Navigate back to QR scanner
10. Tap "Scan Another" — verify scanner is ready for next scan
11. Scan a QR code containing non-URL content (e.g., plain text)
12. Verify appropriate message: "QR code does not contain a valid URL"

**Expected Result:** QR codes with phishing URLs show warning overlay; non-URL QR codes show appropriate message.

---

## Scenario 7: All Proactive Features Active Simultaneously

**Description:** All proactive features are active simultaneously. Multiple phishing URLs are detected from different sources. Verify no duplicate warnings, no conflicts, and no performance degradation.

**Preconditions:**
- All permissions granted (Accessibility, Notification, VPN, Overlay, Clipboard)
- All proactive features enabled (Screen monitoring, Notification listener, VPN, Clipboard monitor)
- All features are active

**Steps:**
1. Send a mock WhatsApp notification with phishing URL `http://phishing.example.com/a`
2. Verify notification listener detects URL and posts pre-open warning
3. Open WhatsApp chat containing the same URL `http://phishing.example.com/a`
4. Verify Accessibility Service detects the same URL
5. Verify NO duplicate warning is posted (same URL, same app — deduplicated)
6. Verify only one threat entry appears in the threat dashboard for this URL
7. Copy a different phishing URL `http://phishing.example.com/b` to clipboard
8. Verify clipboard monitor detects URL and posts warning
9. Navigate to `http://phishing.example.com/b` in browser
10. Verify VPN blocks the URL
11. Verify threat dashboard shows 2 distinct threats (one from notification/screen, one from clipboard/VPN)
12. Verify no app crashes or ANRs during simultaneous feature operation
13. Measure memory usage — verify < 200MB peak
14. Measure battery drain — verify within acceptable range

**Expected Result:** All features work together without conflicts, no duplicate warnings, no crashes, and memory/battery within targets.

---

## Test Environment Requirements

| Requirement | Details |
|---|---|
| Android Emulator | x86_64, API 30+ (Android 11+) |
| Physical Device | Android 10+ with all permissions |
| Mock Notification Sender | Custom test app or ADB command |
| Mock Accessibility Events | UI Automator test framework |
| Mock DNS Queries | Local test server or iptables rules |
| Network Capture | tcpdump or Packet Capture app |
| Profiling Tools | Android Studio Profiler, LeakCanary |

---

## CI Integration

E2E tests are run via `ci/scripts/run-android-e2e-tests.ps1` on every release build.

```powershell
# Run all 7 E2E scenarios
./ci/scripts/run-android-e2e-tests.ps1 -Device "emulator-5554" -Scenarios "1,2,3,4,5,6,7"
```

---

## Test Results

| Scenario | Status | Date | Notes |
|---|---|---|---|
| 1: WhatsApp Notification | ⬜ | — | — |
| 2: WhatsApp Chat (Accessibility) | ⬜ | — | — |
| 3: Browser VPN Block | ⬜ | — | — |
| 4: Clipboard Monitoring | ⬜ | — | — |
| 5: Share Target | ⬜ | — | — |
| 6: QR Scanner | ⬜ | — | — |
| 7: All Features Simultaneous | ⬜ | — | — |
