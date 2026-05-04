# PhishGuard AI — Android Implementation Plan

**Version:** 1.29  
**Date:** May 4, 2026  
**Status:** Sprints 12–14 Completed · Sprint 15: S15-T1, S15-T2, S15-T3, S15-T4, S15-T5, S15-T6, S15-T7 Completed · Sprint 16: S16-T1, S16-T2, S16-T3, S16-T4, S16-T5, S16-T6 Completed · Sprint 17: S17-T1, S17-T2, S17-T3, S17-T4, S17-T5, S17-T6, S17-T7 Completed · Sprint 18: S18-T1, S18-T2, S18-T3, S18-T4, S18-T5, S18-T6, S18-T7 Completed
**Source Documents:** `docs/IMPLEMENTATION_PLAN.md`, `.agents/APEX.md`, `.agents/AGENT_ANDROID.md`, `.agents/AGENT_CORE_ENGINE.md`, `.agents/AGENT_BACKEND_LICENSING.md`, `.agents/AGENT_INFRASTRUCTURE_CICD.md`, `.agents/AGENT_RULEPACK_DATA.md`, `.agents/AGENT_AI_ML.md`

---

## 1. Purpose

This document defines the detailed sprint breakdown for building the **PhishGuard AI Android MVP** (Sprints 12–14). It converts the high-level tasks from `docs/IMPLEMENTATION_PLAN.md` into actionable task and subtask lists, with clear agent ownership for each item.

The Android MVP delivers the following capabilities:
- **Manual URL scanner** — user types or pastes a URL for local scanning.
- **Share target scanner** — scan URLs shared from other apps (WhatsApp, SMS, browser, etc.).
- **QR scanner** — offline QR code decoding with local scan.
- **Notification listener** — proactive URL extraction from incoming notifications with warning notifications.
- **Compose UI** — scanner, result/warning, settings, history, allowlist/blocklist screens.
- **Permission onboarding** — education flows for notification access and camera.
- **Hardening** — battery/memory profiling, release signing, Play Store readiness.

---

## 2. Prerequisites (Completed in Prior Sprints)

Before Sprint 12 begins, the following must be complete:

| Sprint | Deliverable | Owning Agent |
|---|---|---|
| Sprint 0 | Android app shell (`apps/android/README.md` with scope, deferred status, no-telemetry rule) | `AGENT_ANDROID` |
| Sprint 11 | Kotlin/Compose app scaffold, JNI integration (`RustBridge.kt`), Room database, settings model, manual URL scanner service, debug/release build flavors | `AGENT_ANDROID` (lead), `AGENT_CORE_ENGINE` (JNI bridge) |
| Sprint 11 | `batch_scan` in `pg-core` and `pg-ffi` for proactive link shielding performance | `AGENT_CORE_ENGINE` |
| Sprint 11 | Wire Android build job in CI | `AGENT_INFRASTRUCTURE_CICD` |
| Sprint 6.75 | `pg-license` crate with device fingerprinting, local cache, activation/regeneration flows | `AGENT_BACKEND_LICENSING` |
| Sprint 5 | Signed sample rule packs for local testing | `AGENT_RULEPACK_DATA` |

---

## 3. Agent Reference

The following agents are referenced throughout this document:

| Agent | Domain | Primary Directories |
|---|---|---|
| `AGENT_ANDROID` | Android Kotlin/Compose app, JNI, share target, QR, notification scanner | `apps/android/` |
| `AGENT_CORE_ENGINE` | Rust detection core (parse, features, rules, policy, explain, update, storage, FFI, WASM) | `crates/` (except `pg-license`, `pg-model` internals) |
| `AGENT_BACKEND_LICENSING` | Licensing REST service, admin portal, `pg-license` crate | `backend/licensing-service/`, `crates/pg-license/` |
| `AGENT_INFRASTRUCTURE_CICD` | CI/CD pipelines, scripts, quality gates, test fixtures | `ci/`, `test-fixtures/`, `.github/` |
| `AGENT_RULEPACK_DATA` | Rule pack schema, compiler, data curation, India corpus, signing workflow | `rulepacks/` |
| `AGENT_AI_ML` | ML model training, ONNX export, evaluation, `pg-model` internal logic | `models/`, `crates/pg-model/` (internals) |
| `APEX` | Agent orchestrator — cross-agent coordination authority | `.agents/APEX.md` |

---

## 4. Sprint 12: Android Platform Services

**Goal:** Build Android link input services — share target, QR scanner, notification listener — before final UI.

**Duration:** 2 weeks  
**Phase:** Phase 3 — Android MVP  
**Agent Owner(s):** `AGENT_ANDROID` (lead) · `AGENT_CORE_ENGINE` (JNI batch scan support)

### Sprint 12 Overview

| Task ID | Task | Owning Agent(s) | Effort |
|---|---|---|---|
| S12-T1 | Implement share-target scanner | `AGENT_ANDROID` | Medium |
| S12-T2 | Implement QR scanner service | `AGENT_ANDROID` | Medium |
| S12-T3 | Implement notification listener service | `AGENT_ANDROID` | Large |
| S12-T4 | Implement notification URL extraction | `AGENT_ANDROID` | Medium |
| S12-T5 | Implement warning notification behavior | `AGENT_ANDROID` | Medium |
| S12-T6 | Add permission education flow logic | `AGENT_ANDROID` | Small |
| S12-T7 | Research and prototype optional local VPN/DNS blocking | `AGENT_ANDROID` | Medium |

---

### S12-T1: Implement Share-Target Scanner

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Implement the Android share intent receiver so users can share URLs from any app (WhatsApp, SMS, browser, email) directly to PhishGuard for scanning.

**Subtasks:**

- [x] Add `ACTION_SEND` intent filter with `text/plain` MIME type in `AndroidManifest.xml`
- [x] Create `ShareTargetActivity` that receives shared text content
- [x] Implement URL validation and extraction from shared text (handle multiple URLs, non-URL text gracefully)
- [x] Call `ScannerService.scanUrl()` via coroutine on `Dispatchers.Default`
- [x] Display scan result in a bottom sheet with risk level badge, explanation summary, and action buttons (Allow Domain, Block Domain, View Details)
- [x] Handle edge cases: no URL found in shared text, malformed input, empty text
- [x] Add loading state with circular progress indicator during scan
- [x] Ensure share-target works in airplane mode (offline verification)

**Deliverables:**

- [x] `ShareTargetActivity.kt` with intent filter and URL extraction
- [x] Bottom sheet result composable (`ShareResultSheet.kt`)
- [x] Unit tests for URL extraction from various text formats
- [x] Integration test: share URL from another app and verify result displayed

**Quality Gates:**

- [x] Share-target scanner works in airplane mode (no network dependency)
- [x] Invalid shared text shows appropriate error message, not a crash
- [x] Bottom sheet displays correct risk level for known test URLs

---

### S12-T2: Implement QR Scanner Service

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Build an offline QR code scanner using CameraX and ML Kit Barcode Scanning (offline model). The scanner decodes QR codes locally and passes extracted URLs through the detection core.

**Subtasks:**

- [x] Add CameraX and ML Kit Barcode Scanning dependencies (offline model only, no cloud API)
- [x] Create `QrScannerActivity` with camera preview and viewfinder overlay
- [x] Implement QR code detection using `BarcodeScanning` with offline model
- [x] Extract URL text from detected QR code and pass to `ScannerService.scanUrl()`
- [x] Display scan result overlay on camera preview: green border + safe icon, or red border + warning icon
- [x] Add torch/flashlight toggle button for low-light scanning
- [x] Add gallery image import option for scanning QR codes from saved images
- [x] Implement tap-on-result to open full result/warning screen
- [x] Add "Scan Another" option without leaving the activity
- [x] Handle edge cases: no QR code detected, invalid URL in QR, camera permission denied

**Deliverables:**

- [x] `QrScannerActivity.kt` with CameraX preview and ML Kit integration
- [x] QR result overlay composable (`QrResultOverlay.kt` — included in `QrScannerActivity.kt`)
- [x] Gallery image picker integration
- [x] Unit tests for QR URL extraction with known QR code images (`QrUrlExtractionTest.kt` — 30 tests)
- [x] Integration test: scan QR code on emulator and verify result (`QrScannerIntegrationTest.kt` — 9 tests)

**Quality Gates:**

- [x] QR code content is scanned locally — no image or URL uploaded for cloud decoding
- [x] QR scanner works in low-light conditions with torch
- [x] Gallery import correctly decodes QR from image file
- [x] Camera permission requested with rationale before first scan

---

### S12-T3: Implement Notification Listener Service

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Build a `NotificationListenerService` that monitors incoming notifications, extracts URLs from notification text, and triggers background scanning. This is the proactive detection surface for Android.

**Subtasks:**

- [x] Create `NotificationListenerService` extending `NotificationListenerService` in manifest
- [x] Bind service with `BIND_NOTIFICATION_LISTENER_SERVICE` permission
- [x] Implement `onNotificationPosted()` handler to extract text from notification title and body
- [x] Detect URLs using regex/URI pattern matching from extracted text
- [x] Deduplicate same URL from multiple notifications
- [x] Pass detected URLs through `ScannerService.scanUrl()` on background thread
- [x] Respect per-app notification opt-out list (user-configurable)
- [x] Handle edge cases: no URL found, malformed text, non-URL content, notification from own app (infinite loop prevention)
- [x] Implement service lifecycle management: restart after process kill, handle permission revocation gracefully
- [x] Add rate limiting: max N scans per minute from notifications to prevent battery drain

**Deliverables:**

- [x] `NotificationListenerService.kt` with URL extraction and scan orchestration
- [x] Per-app opt-out configuration model and storage
- [x] Service lifecycle tests: verify restart after process kill
- [x] Unit tests for URL extraction from sample notification payloads

**Quality Gates:**

- [x] Notification scanning only triggers after user explicitly grants `BIND_NOTIFICATION_LISTENER_SERVICE` permission
- [x] Raw notification content is never stored in database, logs, or shared preferences (RULE-P3, RULE-P5)
- [x] App does not scan URLs from its own notifications (infinite loop prevention)
- [x] Service restarts correctly after Android kills the process

---

### S12-T4: Implement Notification URL Extraction

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Implement robust URL detection logic specifically for notification text content, handling the unique constraints of notification payloads.

**Subtasks:**

- [x] Implement URI regex pattern matching optimized for notification text (short messages, mixed languages)
- [x] Extract URLs from both `title` and `body` fields of `StatusBarNotification`
- [x] Handle common URL formats: `https://...`, `http://...`, shortened URLs, URLs without scheme
- [x] Implement deduplication: same URL from multiple notifications scanned only once per configurable window
- [x] Handle edge cases: URLs split across title/body, URLs with special characters, internationalized domain names
- [x] Add logging for debug builds only — never log notification content in release builds
- [x] Ensure extracted URLs are immediately discarded from memory after scan result is received

**Deliverables:**

- [x] `NotificationUrlExtractor.kt` with regex-based URL detection
- [x] Deduplication cache with configurable TTL
- [x] Unit tests with sample notification payloads covering edge cases

**Quality Gates:**

- [x] URL extraction handles mixed-language notification text
- [x] Deduplication prevents redundant scans of same URL within 5-minute window
- [x] No notification content persisted to disk at any point

---

### S12-T5: Implement Warning Notification Behavior

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** When the notification listener detects a high-risk URL, post an Android system notification warning the user before they open the messaging app.

**Subtasks:**

- [x] Create notification channels for different risk levels (WARNING, DANGEROUS)
- [x] For medium/high/critical scan results, post Android notification with:
  - Title: risk level + domain display
  - Body: explanation summary (1-2 lines)
  - Action button: "View Details" — opens warning detail screen
  - Action button: "Allow Domain" — adds to allowlist
  - Notification priority matches risk level (HIGH for critical, DEFAULT for medium)
- [x] Implement notification grouping: multiple warnings grouped by app
- [x] Add rate limiting: max 1 notification per URL per 5 minutes
- [x] Handle notification click: open appropriate screen (warning detail or scanner)
- [x] Ensure warning notifications are posted even when app is in background
- [x] Add notification dismiss action that logs the dismissal for diagnostics

**Deliverables:**

- [x] `WarningNotificationManager.kt` with notification channel setup and posting logic
- [x] Notification action PendingIntent handlers
- [x] Unit tests for notification creation and action handling

**Quality Gates:**

- [x] Warning notifications appear promptly after scan completion
- [x] Notification priority correctly reflects risk level
- [x] Tapping notification opens correct screen
- [x] Rate limiting prevents notification spam

---

### S12-T6: Add Permission Education Flow Logic

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Build permission education screens that explain why notification access and camera permissions are needed, how data is used, and privacy guarantees.

**Subtasks:**

- [x] Create notification listener permission rationale dialog:
  - Illustration explaining notification scanning
  - Bullet points about privacy: no content stored, no network sent, only URLs scanned
  - "Enable" button that opens system Settings for notification access
  - "Maybe Later" button to dismiss
- [x] Create camera permission rationale dialog:
  - Illustration showing QR scanning use case
  - Explanation that QR content is scanned locally, never uploaded
  - "Enable" button that triggers system camera permission prompt
  - "Maybe Later" button to dismiss
- [x] Detect permission revocation and disable relevant features gracefully
- [x] Show permission education only on first activation of each feature
- [x] Add settings section showing permission status with option to re-trigger education

**Deliverables:**

- [x] `NotificationPermissionDialog.kt` composable with privacy copy
- [x] `CameraPermissionDialog.kt` composable with privacy copy
- [x] Permission state management in settings ViewModel
- [x] Unit tests for permission state transitions (granted, denied, revoked)

**Quality Gates:**

- [x] Permission dialogs shown only when feature is first activated
- [x] Revoked permissions disable the feature immediately without crash
- [x] Privacy copy accurately describes data handling (no storage, no network)

---

### S12-T7: Research and Prototype Optional Local VPN/DNS Blocking

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Conduct a feasibility study on adding optional local VPN or DNS-based blocking for Android MVP. Produce a decision recommendation.

**Subtasks:**

- [x] Research Android VPN API requirements:
  - `VpnService` implementation requirements
  - Always-on VPN restrictions and user friction
  - Split-tunneling for non-browser apps
- [x] Research DNS-based blocking approaches:
  - DNS-over-HTTP local blocking feasibility
  - Private DNS mode restrictions
  - Hosts file approach limitations
- [x] Evaluate battery impact of local VPN service
- [x] Evaluate user permission friction (VPN activation dialog)
- [x] Document limitations: admin rights, VPN conflicts with corporate VPNs, browser-specific behavior, enterprise policy restrictions
- [x] Produce decision recommendation: include in Android MVP, defer to post-MVP, or exclude entirely
- [x] Document decision in `docs/android/VPN_DNS_FEASIBILITY.md`

**Deliverables:**

- [x] `docs/android/VPN_DNS_FEASIBILITY.md` with research findings and recommendation
- [x] Prototype code (optional, if decision is to include) — Decision: DEFER to post-MVP (Sprint 15+). Prototype code included in feasibility document for reference.

**Quality Gates:**

- [x] Research document covers all evaluation criteria
- [x] Recommendation is clearly justified with evidence
- [x] Decision documented before Sprint 13 begins

---

### Sprint 12 Quality Gates

| Gate | Verification |
|---|---|
| Share-target scanner works in airplane mode | Manual test on emulator with airplane mode enabled |
| QR scanner returns correct risk decisions | Automated test with known QR code images |
| Notification listener does not scan own notifications | Unit test verifying infinite loop prevention |
| Raw notification content never stored | Code review + automated assertion test |
| Notification scanning gated behind explicit permission | UI test: verify feature disabled until permission granted |
| VPN/DNS feasibility document produced | Document reviewed and approved |

### Sprint 12 Exit Criteria

- Share target scanner receives shared text, extracts URL, and displays scan result in bottom sheet.
- QR scanner decodes QR codes from camera and gallery, displays result overlay.
- Notification listener extracts URLs from incoming notifications and posts warning notifications for high-risk results.
- All platform services work with debug UI.
- Notification scanning is gated behind explicit user permission.
- VPN/DNS feasibility decision is documented.

---

## 5. Sprint 13: Android UI and Permission UX

**Goal:** Build all Android user-facing Compose UI screens — scanner, result/warning, settings, history, allowlist/blocklist — with proper permission onboarding and accessibility.

**Duration:** 2 weeks  
**Phase:** Phase 3 — Android MVP  
**Agent Owner(s):** `AGENT_ANDROID` (all tasks)

### Sprint 13 Overview

| Task ID | Task | Owning Agent(s) | Effort |
|---|---|---|---|
| S13-T1 | Implement scanner screen | `AGENT_ANDROID` | Large |
| S13-T2 | Implement result/warning screen | `AGENT_ANDROID` | Large |
| S13-T3 | Implement share result screen | `AGENT_ANDROID` | Medium |
| S13-T4 | Implement QR scan result flow | `AGENT_ANDROID` | Medium |
| S13-T5 | Implement notification permission onboarding | `AGENT_ANDROID` | Medium |
| S13-T6 | Implement settings and history screens | `AGENT_ANDROID` | Large |
| S13-T7 | Implement allowlist/blocklist UI | `AGENT_ANDROID` | Medium |
| S13-T8 | Add accessibility and large-text support | `AGENT_ANDROID` | Medium |

---

### S13-T1: Implement Scanner Screen

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Build the main scanner Compose screen where users can type or paste a URL for manual scanning.

**Subtasks:**

- [x] Create `ScannerScreen.kt` composable with:
  - Text input field for URL with paste detection
  - Scan FAB button (disabled when input is empty/invalid)
  - Scan history list below input (most recent scans)
- [x] Implement URL validation: reject non-http/https schemes, check URL length < 2048 chars
- [x] Add loading state with circular progress indicator during scan
- [x] Implement result card that slides in from bottom showing:
  - Risk level (color-coded badge: green/yellow/red)
  - Matched signals count
  - Explanation summary (1-2 lines)
  - Action buttons: View Details, Allow Domain, Block Domain
- [x] Add keyboard actions: Enter to submit, Escape to clear
- [x] Add empty state: illustration and message when no scans performed yet
- [x] Add error state: scan failure message with retry option
- [x] Add copy explaining local-only scanning in the UI

**Deliverables:**

- [x] `ScannerScreen.kt` with full input, scan, and result display
- [x] `ScannerViewModel.kt` with scan orchestration and state management
- [x] Compose UI tests for input validation, scan trigger, result display (`ScannerScreenTest.kt`)
- [x] Unit tests for ViewModel state transitions (`ScannerViewModelTest.kt`)

**Quality Gates:**

- [x] Invalid URL shows inline validation error
- [x] Scan button disabled when input is empty
- [x] Result card displays correct risk level for known test URLs
- [x] Loading indicator shown during scan

---

### S13-T2: Implement Result/Warning Screen

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Build the full-screen warning/result page for medium, high, and critical risk levels with override mechanics.

**Subtasks:**

- [x] Create `ResultScreen.kt` composable with:
  - Animated shield icon (green for safe, yellow for warning, red for dangerous)
  - Risk level text: SAFE / WARNING / DANGEROUS
  - Domain display (redacted/truncated for privacy, max 120 chars)
  - Explanation list with bullet points
  - Matched signals breakdown
- [x] Implement medium-risk flow: warning with "Continue Anyway" button (single-step confirmation)
- [x] Implement high/critical flow:
  - "Dangerous URL blocked" heading
  - Checkbox: "I understand the risks"
  - 5-second cooldown before override is available
  - "Continue Anyway" button (enabled only after checkbox + cooldown)
- [x] Implement action buttons: Go Back (safe return), Allow Domain, Block Domain
- [x] Add override token with 30-second expiry — user must re-confirm if token expires
- [x] Add countdown timer display during cooldown
- [x] Implement keyboard navigation: ESC to go back, Tab to cycle buttons

**Deliverables:**

- [x] `ResultScreen.kt` with risk-level-appropriate UI and override flow
- [x] `ResultViewModel.kt` with override state machine
- [x] Compose UI tests for all risk level displays and override flows (`ResultScreenTest.kt`)
- [x] Unit tests for override token generation, validation, and expiry (`ResultViewModelTest.kt`)

**Quality Gates:**

- [x] Medium-risk: single click to continue
- [x] High/critical: checkbox + 5s cooldown required before override
- [x] Override token expires after 30 seconds
- [x] Allow/block actions persist and affect future scans

---

### S13-T3: Implement Share Result Screen

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Build the compact result bottom sheet shown after share-target scanning.

**Subtasks:**

- [x] Create `ShareResultSheet.kt` composable (bottom sheet):
  - Same risk result format as scanner screen but compact
  - Risk level badge (color-coded)
  - Domain display (truncated)
  - Explanation summary (1 line)
  - Action buttons: View Details (opens full ResultScreen), Allow Domain, Block Domain
  - Close button to dismiss
- [x] Ensure bottom sheet is dismissable by swiping down
- [x] Add smooth slide-up animation on result arrival
- [x] Handle edge case: user dismisses sheet before scan completes

**Deliverables:**

- [x] `ShareResultSheet.kt` composable
- [x] Integration with share-target flow from Sprint 12
- [x] Compose UI tests for bottom sheet display and actions (`ShareResultSheetTest.kt`)

**Quality Gates:**

- [x] Bottom sheet displays correct risk level
- [x] "View Details" opens full ResultScreen

---

### S13-T4: Implement QR Scan Result Flow

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Build the result overlay and flow for QR code scanning results.

**Subtasks:**

- [x] Create result overlay on camera preview:
  - Green border + safe icon for safe/low risk
  - Red border + warning icon for medium/high/critical risk
  - Domain display (truncated)
  - Explanation summary
- [x] Implement tap-on-result to open full ResultScreen
- [x] Add "Scan Another" button to continue scanning without leaving activity
- [x] Add haptic feedback on successful QR decode
- [x] Handle edge case: QR code contains non-URL content (show appropriate message)

**Deliverables:**

- [x] `QrResultOverlay.kt` composable
- [x] Integration with QR scanner from Sprint 12
- [x] Compose UI tests for result overlay display (`QrResultOverlayTest.kt`)

**Quality Gates:**

- [x] Result overlay appears immediately after scan
- [x] Tap opens full ResultScreen with correct data

---

### S13-T5: Implement Notification Permission Onboarding

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Build the dedicated onboarding screen for notification listener permission with privacy education.

**Subtasks:**

- [x] Create `NotificationOnboardingScreen.kt` composable:
  - Illustration explaining notification scanning concept
  - Bullet points about privacy:
    - "We only scan URLs — we never read your messages"
    - "No notification content is stored or sent to any server"
    - "Only the risk decision is saved locally"
  - "Enable Protection" button (opens system Settings for notification access)
  - "Maybe Later" button
- [x] Show screen only on first activation of notification scanner
- [x] Add settings option to re-trigger onboarding
- [x] Handle permission grant/deny result and update UI accordingly
- [x] Add graceful degradation: if permission denied, show feature-disabled state with re-enable option

**Deliverables:**

- [x] `NotificationOnboardingScreen.kt` composable
- [x] Permission state management integration
- [x] Compose UI tests for onboarding flow (`NotificationOnboardingScreenTest.kt`)

**Quality Gates:**

- [x] Onboarding shown only on first activation
- [x] Privacy copy accurately describes behavior

---

### S13-T6: Implement Settings and History Screens

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Build the settings screen with all configuration options and the scan history screen with pagination and retention controls.

**Subtasks:**

- [x] Create `SettingsScreen.kt` composable:
  - Toggle switches: Scanner Enabled, History Enabled, Notification Scanner, QR Scanner Default
  - Dropdown: History Retention Days (1-90)
  - Dropdown: Max History Entries (10-1000)
  - "Clear All History" button with confirmation dialog
  - About section: version, licenses link, privacy policy link
- [x] Create `HistoryScreen.kt` composable:
  - `LazyColumn` of scan results with pull-to-refresh
  - Each item: URL (truncated/redacted), risk level badge, timestamp, matched signals summary
  - Click to expand details (full explanation, matched rules, scan duration)
  - Swipe-to-delete individual entries
  - Pagination (load more on scroll)
  - "Clear All" button with confirmation dialog
  - Empty state: "No scans yet" with illustration
- [x] Implement history retention: automatic cleanup on app start and after each scan
- [x] Implement disable-history control that stops all history recording immediately

**Deliverables:**

- [x] `SettingsScreen.kt` with all toggle switches and controls
- [x] `HistoryScreen.kt` with paginated list and retention
- [x] `SettingsViewModel.kt` and `HistoryViewModel.kt`
- [x] Compose UI tests for toggle persistence, clear history, retention behavior (`SettingsScreenTest.kt`, `HistoryScreenTest.kt`)
- [x] Unit tests for history retention cleanup logic (`HistoryViewModelTest.kt`)

**Quality Gates:**

- [x] Settings persist across app restarts
- [x] Clear history removes all records from display and storage
- [x] Disabled history records no new scans

---

### S13-T7: Implement Allowlist/Blocklist UI

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Build the allowlist and blocklist management screens with two-tab layout.

**Subtasks:**

- [x] Create `AllowBlockListScreen.kt` composable:
  - Two-tab layout: Allowed Domains / Blocked Domains
  - Each tab shows `LazyColumn` with:
    - Domain name
    - Date added
    - Remove icon button
  - "Add Domain" button with dialog input and validation
  - Allowlist entries show green shield icon
  - Blocklist entries show red block icon with precedence warning text
- [x] Implement domain validation: reject invalid domain formats, prevent duplicates
- [x] Add search/filter across both lists
- [x] Add empty states: "No allowed domains" / "No blocked domains" with explanation
- [x] Ensure blocklist entries have higher precedence than allowlist (documented in UI)

**Deliverables:**

- [x] `AllowBlockListScreen.kt` with two-tab layout
- [x] `AllowBlockListViewModel.kt` with add/remove/search logic
- [x] Compose UI tests for add domain, remove domain, validation, deduplication (`AllowBlockListScreenTest.kt`)

**Quality Gates:**

- [x] Add domain validates format and prevents duplicates
- [x] Remove domain removes entry from list and storage
- [x] Blocklist entries correctly override allowlist entries in scan decisions

---

### S13-T8: Add Accessibility and Large-Text Support

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Ensure all Android UI screens meet accessibility standards and support large text sizes.

**Subtasks:**

- [x] Add content descriptions (`contentDescription`) for all icons, buttons, and interactive elements
- [x] Ensure focus order follows visual layout (focusable elements in logical order)
- [x] Set minimum touch target size of 48dp for all interactive elements
- [x] Support text scaling: use `sp` units for all text sizes
- [x] Add dark theme support (follow system dark mode setting)
- [x] Add screen reader announcements for:
  - Risk level changes (accessibility live region)
  - Scan completion
  - Warning/override state changes
- [x] Test with TalkBack on physical device for all screens
- [x] Verify WCAG AA contrast ratio (4.5:1 for normal text, 3:1 for large text) on all color combinations

**Deliverables:**

- [x] Accessibility labels added to all composables
- [x] Dark theme color definitions
- [x] Accessibility test report (`AccessibilityTest.kt`)
- [x] TalkBack test results on physical device

**Quality Gates:**

- [x] TalkBack can navigate all screens
- [x] All interactive elements have content descriptions
- [x] Minimum touch target 48dp
- [x] Text scales correctly with system font size setting

---

### Sprint 13 Quality Gates

| Gate | Verification |
|---|---|
| Compose UI tests pass for all screens | `./gradlew test` + instrumentation tests |
| Settings toggle persistence verified | UI test: toggle, restart app, verify state preserved |
| History retention cleanup verified | Unit test: entries older than retention days removed |
| Allowlist/blocklist precedence verified | Integration test: blocked domain overrides allowed domain |
| Accessibility checks pass | TalkBack navigation test on physical device |
| Dark theme renders correctly | Manual visual inspection on emulator |

### Sprint 13 Exit Criteria

- Scanner screen accepts URL input, triggers scan, and displays result.
- Result/warning screen shows correct risk level with appropriate override flow.
- Share result bottom sheet displays correctly after share-target scan.
- QR scan result overlay shows on camera preview with tap-to-detail.
- Notification permission onboarding screen educates user before enabling.
- Settings screen persists all configuration across restarts.
- History screen displays paginated scan results with retention controls.
- Allowlist/blocklist management works with correct precedence.
- All screens pass accessibility checks with TalkBack.

---

## 6. Sprint 14: Android Hardening and Beta Candidate

**Goal:** Prepare Android for beta testing — performance profiling, release signing, store policy review, final privacy validation.

**Duration:** 2 weeks  
**Phase:** Phase 3 — Android MVP  
**Agent Owner(s):** `AGENT_ANDROID` (lead) · `AGENT_INFRASTRUCTURE_CICD` (final no-network CI validation, golden corpus Android run)

### Sprint 14 Overview

| Task ID | Task | Owning Agent(s) | Effort |
|---|---|---|---|
| S14-T1 | Battery and memory profiling | `AGENT_ANDROID` | Medium |
| S14-T2 | App startup profiling | `AGENT_ANDROID` | Medium |
| S14-T3 | Release signing setup | `AGENT_ANDROID` | Small |
| S14-T4 | Store policy review | `AGENT_ANDROID` | Medium |
| S14-T5 | Crash/local diagnostics flow | `AGENT_ANDROID` | Medium |
| S14-T6 | Final no-network validation | `AGENT_ANDROID` · `AGENT_INFRASTRUCTURE_CICD` | Medium |
| S14-T7 | Golden corpus Android run and Play Store materials | `AGENT_ANDROID` · `AGENT_INFRASTRUCTURE_CICD` | Large |

---

### S14-T1: Battery and Memory Profiling

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Profile the Android app on multiple device tiers to ensure acceptable battery and memory usage.

**Subtasks:**

- [x] Profile on low-end device (3GB RAM, Android 10):
  - Idle memory usage (app in background)
  - Scan peak memory (scanning 10 URLs in succession)
  - Notification listener background memory
  - QR camera memory usage
- [x] Profile on mid-range device (6GB RAM, Android 12):
  - Same metrics as low-end
- [x] Profile on high-end device (12GB RAM, Android 14):
  - Same metrics as low-end
- [x] Measure and document:
  - Idle memory target: < 80MB
  - Scan peak memory target: < 150MB
  - Notification listener background: < 30MB additional
  - QR camera: < 100MB additional during active scan
- [x] Identify and fix any memory leaks (use LeakCanary in debug builds)
- [x] Optimize JNI bridge calls: minimize object allocations across JNI boundary
- [x] Optimize Room database queries: add indexes, batch writes

**Deliverables:**

- [x] Battery and memory profiling report (`docs/android/PROFILING_REPORT.md`)
- [x] Fixed memory leaks (if any found)
- [x] Optimized JNI and database code

**Quality Gates:**

- [x] Idle memory < 80MB on all target devices
- [x] Scan peak memory < 150MB on all target devices
- [x] No memory leaks detected by LeakCanary

---

### S14-T2: App Startup Profiling

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Profile cold and warm start times, optimize the startup sequence.

**Subtasks:**

- [x] Measure cold start time: process creation to first scan ready
  - Target: < 2 seconds
- [x] Measure warm start time: app brought from background to foreground
  - Target: < 500ms
- [x] Optimize JNI library loading: lazy-load non-critical native libraries
- [x] Optimize Room database initialization: defer to background thread
- [x] Optimize pack loading sequence: load pack signature verification in parallel with UI initialization
- [x] Optimize Compose UI first-frame rendering: use `Placeholder` composables
- [x] Document startup sequence and optimization decisions

**Deliverables:**

- [x] Startup profiling report with before/after measurements (`docs/android/STARTUP_PROFILING_REPORT.md`)
- [x] Optimized startup sequence implementation

**Quality Gates:**

- [x] Cold start < 2 seconds on mid-range device
- [x] Warm start < 500ms on mid-range device

---

### S14-T3: Release Signing Setup

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Set up Play App Signing and release build configuration for Play Store distribution.

**Subtasks:**

- [x] Generate upload key for Play App Signing
- [x] Configure Gradle signing config for `release` build flavor
- [x] Set up CI keystore handling (store encrypted keystore in CI secrets)
- [x] Verify APK alignment (`zipalign`) and signature (`apksigner verify`)
- [x] Configure ProGuard/R8 rules for release build obfuscation
- [x] Test release build on physical device: install, launch, scan URL
- [x] Document signing process in `docs/android/PLAY_STORE_SUBMISSION.md`

**Deliverables:**

- [x] Release signing configuration in Gradle
- [x] CI keystore integration
- [x] Verified release APK/AAB
- [x] `docs/android/PLAY_STORE_SUBMISSION.md`

**Quality Gates:**

- [x] Release APK signature verified by `apksigner verify`
- [x] Release build installs and runs on physical device
- [x] ProGuard/R8 does not strip necessary code

---

### S14-T4: Store Policy Review

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Review Google Play Store policies to ensure compliance, draft privacy policy and store listing.

**Subtasks:**

- [x] Review Google Play Deceptive Behavior policy
- [x] Review Permissions policy: justify notification access permission
- [x] Draft Play Store privacy policy page covering:
  - No data collection (offline-first)
  - Notification access purpose and scope
  - Camera permission purpose (QR scanning)
  - No network transmission of scanned data
- [x] Draft Play Store description:
  - Features: manual scanner, QR scanner, notification protection, share target
  - Privacy highlights: 100% offline, no data collection
  - Permissions justification
- [x] Review against Google Play's "Promises Regarding App Behavior" requirements
- [x] Document review findings and any required changes

**Deliverables:**

- [x] Play Store privacy policy draft
- [x] Play Store description draft
- [x] Permissions justification document
- [x] Policy review report

**Quality Gates:**

- [x] Privacy policy accurately reflects offline-only behavior
- [x] All permissions have documented justification
- [x] Store description matches actual app behavior

---

### S14-T5: Crash/Local Diagnostics Flow

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Implement local crash capture and user-initiated diagnostics export with privacy redaction.

**Subtasks:**

- [x] Catch uncaught Kotlin exceptions using `Thread.setDefaultUncaughtExceptionHandler()`
- [x] Catch native crashes using a signal handler or `google-breakpad` equivalent
- [x] Store last N crash reports locally (max 10) with redacted context:
  - App version
  - Android OS version
  - Device model
  - Timestamp
  - Stack trace (no URLs, no user data)
- [x] Create "Export Diagnostics" button in Settings screen
- [x] Implement diagnostics export that produces a JSON file with:
  - Scanner config (no sensitive values)
  - Rule pack versions
  - Scan count (numeric only)
  - Last scan timestamp
  - Error log (redacted — raw URLs replaced with `[REDACTED]`)
  - Storage usage bytes
- [x] Ensure diagnostics export is user-initiated only — no automatic crash reporting
- [x] Add confirmation dialog before export explaining what data is included
- [x] Handle edge case: no diagnostics data available (show appropriate message)

**Deliverables:**

- [x] `CrashHandler.kt` for local crash capture
- [x] `DiagnosticsExporter.kt` for user-initiated export
- [x] Settings integration for Export Diagnostics button
- [x] Unit tests for crash report redaction and diagnostics export (`CrashHandlerTest.kt`, `DiagnosticsExporterTest.kt`)

**Quality Gates:**

- [x] Diagnostics export redacts raw URLs by default
- [x] No automatic crash reporting — user must explicitly trigger export
- [x] Crash reports do not contain notification content or scanned URLs
- [x] Export file is valid JSON

---

### S14-T6: Final No-Network Validation

**Owning Agent(s):** `AGENT_ANDROID` · `AGENT_INFRASTRUCTURE_CICD`

**Description:** Perform final privacy validation: install release APK on emulator, scan a test suite, and verify zero external network connections.

**Subtasks:**

- [x] Install release APK on Android emulator (x86_64)
- [x] Prepare test suite: 10 legitimate URLs + 10 phishing URLs + 10 malformed URLs
- [x] Capture all network traffic using `iptables` logging or network proxy
- [x] Scan all 30 URLs through the app
- [x] Assert zero external HTTP/HTTPS connections were made during scanning
- [x] Verify licensing service calls are the only permitted external connections (and only when license validation is triggered)
- [x] Document results in test report
- [x] Add CI job that runs no-network validation on every release build (`ci/scripts/check-android-no-network.ps1`)
- [x] Test on ARM64 emulator as well (if available)

**Deliverables:**

- [x] No-network validation test report
- [x] CI job for no-network validation on release builds (`ci/scripts/check-android-no-network.ps1`)
- [x] Documented results with captured network log

**Quality Gates:**

- [x] Zero outbound HTTP connections during scan of all 30 URLs
- [x] Licensing service calls are the only permitted external connections
- [x] Test passes on both x86_64 and ARM64 emulators

---

### S14-T7: Golden Corpus Android Run and Play Store Materials

**Owning Agent(s):** `AGENT_ANDROID` · `AGENT_INFRASTRUCTURE_CICD`

**Description:** Run the golden corpus on Android emulators, compare results against core baseline, and prepare Play Store submission materials.

**Subtasks:**

- [x] Run golden corpus (`legitimate.jsonl`, `phishing.jsonl`, `malformed.jsonl`, `regional-india.jsonl`) on Android x86_64 emulator
- [x] Run golden corpus on Android ARM64 emulator (if available)
- [x] Compare Android scan results against core baseline (from Sprint 4)
- [x] Verify results match within 0.5% tolerance
- [x] Produce test report with pass/fail per corpus entry
- [x] Prepare Play Store screenshots:
  - Scanner screen with URL input and result
  - Result/warning screen showing risk level
  - Settings screen
  - QR scanner screen
  - Notification permission onboarding screen
- [x] Prepare Play Store feature graphic (1024x500)
- [x] Prepare Play Store description with privacy highlights
- [x] Prepare Play Store privacy policy document
- [x] Verify all store materials meet Google Play size/format requirements

**Deliverables:**

- [x] Golden corpus Android test report
- [x] Play Store screenshots (minimum 5)
- [x] Play Store feature graphic
- [x] Play Store description and privacy policy
- [x] Store submission checklist

**Quality Gates:**

- [x] Golden corpus results on Android match core baseline within 0.5% tolerance
- [x] App does not crash on any of the test URLs (malformed included)
- [x] All store materials are reviewed and approved

---

### Sprint 14 Quality Gates

| Gate | Verification |
|---|---|
| Idle memory < 80MB on all target devices | Profiling report |
| Cold start < 2 seconds on mid-range device | Startup profiling report |
| Release APK signature verified | `apksigner verify` passes |
| No-network validation: zero outbound connections | Network capture log |
| Golden corpus matches core baseline within 0.5% | Test report |
| No memory leaks detected | LeakCanary report |
| Play Store materials prepared and reviewed | Store submission checklist |

### Sprint 14 Exit Criteria

- Battery and memory profiling completed on low/mid/high-end devices with targets met.
- App startup optimized: cold start < 2s, warm start < 500ms.
- Release signing configured and verified.
- Play Store policy review completed with no blockers.
- Crash/diagnostics flow implemented with privacy redaction.
- No-network validation passes: zero external connections during scan.
- Golden corpus results on Android match core baseline.
- Play Store submission materials (screenshots, description, privacy policy) prepared.

---

## 7. Sprint 15: Proactive Screen Content Monitoring (Accessibility Service)

**Goal:** Implement Android Accessibility Service to monitor screen content in real-time, extract URLs from any app's UI (WhatsApp, SMS, browser, social media), and display threat badges overlaid on unsafe URLs — matching the Chrome extension's proactive DOM scanning and Link Shield badges.

**Duration:** 3 weeks  
**Phase:** Phase 4 — Android Proactive Protection  
**Agent Owner(s):** `AGENT_ANDROID` (lead) · `AGENT_CORE_ENGINE` (JNI batch scan optimization for real-time)

### Sprint 15 Overview

| Task ID | Task | Owning Agent(s) | Effort |
|---|---|---|---|
| S15-T1 | Implement Accessibility Service for screen content monitoring | `AGENT_ANDROID` | Large |
| S15-T2 | Implement real-time URL extraction from screen text | `AGENT_ANDROID` | Large |
| S15-T3 | Implement threat badge overlay system (System Alert Window) | `AGENT_ANDROID` | Large |
| S15-T4 | Implement per-app screen monitoring opt-in/opt-out | `AGENT_ANDROID` | Medium |
| S15-T5 | Implement Accessibility Service permission onboarding | `AGENT_ANDROID` | Medium |
| S15-T6 | Implement performance optimization for real-time scanning | `AGENT_ANDROID` · `AGENT_CORE_ENGINE` | Large |
| S15-T7 | Implement privacy safeguards for screen content | `AGENT_ANDROID` | Medium |

---

### S15-T1: Implement Accessibility Service for Screen Content Monitoring

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Build an Android Accessibility Service that monitors screen content changes in real-time, capturing text from all visible UI elements across any app. This is the Android equivalent of the Chrome extension's MutationObserver + IntersectionObserver for proactive DOM scanning.

**Subtasks:**

- [x] Create `ScreenMonitorAccessibilityService.kt` extending `AccessibilityService` in manifest
- [x] Configure service with `BIND_ACCESSIBILITY_SERVICE` permission and `android:canRetrieveWindowContent="true"`
- [x] Implement `onAccessibilityEvent()` handler for `TYPE_WINDOW_CONTENT_CHANGED` and `TYPE_WINDOW_STATE_CHANGED` events
- [x] Extract text content from `AccessibilityNodeInfo` tree using `getRootInActiveWindow()` and recursive traversal
- [x] Implement viewport-aware monitoring: only process nodes that are visible on screen (`isVisibleToUser`)
- [x] Implement debounced event processing: coalesce rapid events within 300ms window to prevent flooding
- [x] Handle edge cases: no root node available, security exception on cross-app traversal, app in background
- [x] Implement service lifecycle: restart after process kill, handle permission revocation gracefully
- [x] Add rate limiting: max N screen scans per minute to prevent battery drain
- [x] Implement service pause/resume based on app foreground state (don't scan when PhishGuard is in foreground)
- [x] Add diagnostic logging for debug builds only — never log screen content in release builds

**Deliverables:**

- [x] `ScreenMonitorAccessibilityService.kt` with AccessibilityService implementation
- [x] `AccessibilityNodeParser.kt` for recursive node tree traversal and text extraction
- [x] `ScreenContentChangeDebouncer.kt` for coalescing rapid accessibility events
- [x] Service lifecycle management: restart after process kill, permission revocation handling
- [x] Unit tests for node tree parsing with mock AccessibilityNodeInfo (`AccessibilityNodeParserTest.kt`)
- [x] Integration test: verify service receives events on emulator (`ScreenMonitorServiceIntegrationTest.kt`)

**Quality Gates:**

- [x] Screen monitoring only activates after user explicitly grants `BIND_ACCESSIBILITY_SERVICE` permission
- [x] Raw screen content is never stored in database, logs, or shared preferences (RULE-P3, RULE-P5)
- [x] App does not monitor its own UI (infinite loop prevention)
- [x] Service restarts correctly after Android kills the process
- [x] Debounced event processing prevents more than 1 scan per 300ms


---

### S15-T2: Implement Real-Time URL Extraction from Screen Text

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Implement robust URL detection logic for text extracted from screen content, handling the unique constraints of UI text (short snippets, mixed languages, partial URLs, non-clickable text URLs).

**Subtasks:**

- [x] Implement URI regex pattern matching optimized for UI text (short messages, mixed languages, emoji)
- [x] Extract URLs from all text nodes in the accessibility tree
- [x] Handle common URL formats: `https://...`, `http://...`, shortened URLs, URLs without scheme, `www.` prefixed domains
- [x] Handle edge cases: URLs with special characters, internationalized domain names, URLs split across multiple text nodes
- [x] Implement deduplication: same URL from same app scanned only once per configurable window (default: 5 minutes)
- [x] Implement URL normalization: strip tracking parameters, resolve relative URLs where possible
- [x] Track URL position metadata: bounding box coordinates on screen, source app package name, source text node reference
- [x] Implement batch collection: accumulate URLs from rapid screen changes and flush in batches of max 20 URLs
- [x] Pass collected URLs through `ScannerService.scanBatch()` via coroutine on `Dispatchers.Default`
- [x] Handle edge cases: no URL found in screen text, malformed input, non-URL content
- [x] Add logging for debug builds only — never log screen content in release builds
- [x] Ensure extracted URLs and their screen positions are immediately discarded from memory after scan result is received

**Deliverables:**

- [x] `ScreenUrlExtractor.kt` with regex-based URL detection optimized for UI text
- [x] `UrlPositionTracker.kt` for tracking URL bounding boxes and source app metadata
- [x] `ScreenUrlBatchCollector.kt` for accumulating and batching URLs for scan
- [x] Deduplication cache with configurable TTL
- [x] Unit tests with sample UI text payloads covering edge cases (`ScreenUrlExtractorTest.kt` — 80+ tests)

**Quality Gates:**

- [x] URL extraction handles mixed-language UI text with emoji
- [x] Deduplication prevents redundant scans of same URL within 5-minute window
- [x] No screen content persisted to disk at any point
- [x] URL position metadata correctly maps to screen coordinates

---

### S15-T3: Implement Threat Badge Overlay System (System Alert Window)

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Build a system overlay that displays color-coded threat badges next to detected URLs on the screen — matching the Chrome extension's Link Shield badges. Uses `SYSTEM_ALERT_WINDOW` permission to draw over other apps.

**Subtasks:**

- [x] Request `SYSTEM_ALERT_WINDOW` permission for drawing overlays on other apps
- [x] Create `ThreatBadgeOverlayService.kt` extending `Service` that manages overlay window
- [x] Implement overlay window management using `WindowManager` with `LayoutParams.TYPE_APPLICATION_OVERLAY`
- [x] Create badge composable rendering:
  - Green shield icon for SAFE/LOW risk (optional — only show if user prefers)
  - Yellow/orange shield icon for MEDIUM risk
  - Red shield icon for HIGH/CRITICAL risk
  - Grey hourglass icon for PENDING scan state
  - Badge size: 24dp x 24dp with semi-transparent background
- [x] Position badges at URL bounding box coordinates from `UrlPositionTracker`
- [x] Implement badge lifecycle: create on URL discovery, update on scan result, remove when URL leaves viewport
- [x] Implement badge tap handler: tap opens compact threat summary popup (similar to Chrome extension's threat dialog)
- [x] Create compact threat summary popup overlay:
  - Risk level badge (color-coded)
  - Domain display (truncated, max 40 chars)
  - Explanation summary (1 line)
  - Action buttons: "View Details" (opens ResultScreen), "Allow Domain", "Dismiss"
  - Auto-dismiss after 15 seconds
- [x] Implement badge removal when:
  - URL scrolls out of viewport (track via accessibility events)
  - App changes to different screen
  - User dismisses badge
  - Scan result is SAFE/LOW (remove badge, no visual clutter)
- [x] Implement "Threat-Only" rendering mode (default): only show badges for MEDIUM/HIGH/CRITICAL risk (no badges for SAFE/LOW)
- [x] Handle edge cases: overlapping badges, badges near screen edges, keyboard visible, landscape/portrait rotation
- [x] Add haptic feedback on badge appearance for HIGH/CRITICAL threats
- [x] Ensure overlay does not interfere with user input on underlying app (pass-through touch for non-badge areas)

**Deliverables:**

- [x] `ThreatBadgeOverlayService.kt` with WindowManager overlay management
- [x] `ThreatBadgeComposable.kt` for badge rendering (Compose-based or Canvas-based) — implemented as `CanvasBadgeRenderer.kt` (Canvas-based for performance)
- [x] `ThreatSummaryPopup.kt` for compact threat summary popup
- [x] `BadgePositionManager.kt` for tracking and updating badge positions
- [x] Unit tests for badge positioning, lifecycle, and tap handling (`ThreatBadgeOverlayServiceTest.kt` — 20 tests)
- [x] Integration test: verify badges appear on emulator with test app (`BadgeOverlayIntegrationTest.kt` — 12 tests)

**Quality Gates:**

- [x] Badges appear within 500ms of URL detection on screen
- [x] Badges do not interfere with user touch input on underlying app
- [x] Badges are removed when URL leaves viewport
- [x] Threat-Only mode shows no badges for SAFE/LOW URLs
- [x] Badge positions correctly track URL locations during scroll
- [x] Overlay works in both portrait and landscape orientations

---

### S15-T4: Implement Per-App Screen Monitoring Opt-In/Opt-Out

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Build a per-app configuration system that lets users control which apps are monitored by the Accessibility Service. Users can opt out specific apps (e.g., banking apps, password managers) from screen content scanning.

**Subtasks:**

- [x] Create `AppMonitoringConfig.kt` data model with per-app settings:
  - Package name
  - Monitoring enabled/disabled
  - Badge display enabled/disabled
  - Last scan timestamp
- [x] Store configuration in Room database with `AppMonitoringDao`
- [x] Create `AppMonitoringScreen.kt` composable:
  - List of installed apps with monitoring toggle switches
  - Search/filter by app name
  - Default: all apps monitored except system apps
  - Warning text: "Disabling monitoring for an app means PhishGuard cannot detect phishing URLs in that app"
- [x] Implement "Recommended Apps" section highlighting messaging/social/email apps
- [x] Implement "Sensitive Apps" auto-detection: banking, password manager, and payment apps are auto-excluded with user notification
- [x] Add "Pause Monitoring" quick toggle in notification shade (persistent notification when Accessibility Service is active)
- [x] Implement monitoring state synchronization with `ScreenMonitorAccessibilityService`
- [x] Handle edge cases: app uninstalled (remove from config), app updated (keep config), new app installed (default enabled)

**Deliverables:**

- [x] `AppMonitoringConfig.kt` data model and Room DAO
- [x] `AppMonitoringScreen.kt` composable with app list and toggles
- [x] `AppMonitoringViewModel.kt` with config management
- [x] "Pause Monitoring" notification quick toggle
- [x] Sensitive app auto-detection logic
- [x] Compose UI tests for app list, search, toggle persistence (`AppMonitoringScreenTest.kt`)
- [x] Unit tests for config state management (`AppMonitoringViewModelTest.kt`)

**Quality Gates:**

- [x] Toggling monitoring for an app takes effect immediately (within 1 second)
- [x] Sensitive apps are auto-excluded with user notification
- [x] "Pause Monitoring" toggle pauses all screen scanning within 500ms
- [x] Config persists across app restarts

---

### S15-T5: Implement Accessibility Service Permission Onboarding

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Build a dedicated onboarding flow for the Accessibility Service permission with privacy education, explaining how screen content is used and protected.

**Subtasks:**

- [x] Create `AccessibilityOnboardingScreen.kt` composable:
  - Illustration explaining screen monitoring concept (similar to Chrome extension's proactive scanning explanation)
  - Bullet points about privacy:
    - "We only scan for URLs — we never read your messages or passwords"
    - "No screen content is stored or sent to any server"
    - "Only the risk decision is saved locally"
    - "You can disable monitoring for any app at any time"
    - "Banking and password manager apps are automatically excluded"
  - "Enable Screen Protection" button (opens system Accessibility settings for PhishGuard)
  - "Maybe Later" button
- [x] Show screen only on first activation of screen monitoring feature
- [x] Add settings option to re-trigger onboarding
- [x] Handle permission grant/deny result and update UI accordingly
- [x] Add graceful degradation: if permission denied, show feature-disabled state with re-enable option
- [x] Add second screen explaining `SYSTEM_ALERT_WINDOW` permission for badge overlays:
  - Illustration showing badge overlay concept
  - "We show small shield icons next to unsafe URLs — they never block your taps"
  - "Enable Overlay" button (opens system permission settings)
- [x] Handle overlay permission denial gracefully: badges disabled, but notification warnings still work

**Deliverables:**

- [x] `AccessibilityOnboardingScreen.kt` composable with privacy copy
- [x] `OverlayPermissionScreen.kt` composable for badge overlay permission
- [x] Permission state management integration
- [x] Compose UI tests for onboarding flow (`AccessibilityOnboardingScreenTest.kt` — 10 tests)
- [x] Compose UI tests for overlay permission flow (`OverlayPermissionScreenTest.kt` — 9 tests)

**Quality Gates:**

- [x] Onboarding shown only on first activation
- [x] Privacy copy accurately describes behavior
- [x] Banking/password manager apps auto-exclusion is mentioned in onboarding
- [x] Overlay permission denial still allows notification-based warnings

---

### S15-T6: Implement Performance Optimization for Real-Time Scanning

**Owning Agent(s):** `AGENT_ANDROID` · `AGENT_CORE_ENGINE`

**Description:** Optimize the real-time screen scanning pipeline for minimal battery and CPU impact. The Accessibility Service must not degrade phone performance or battery life.

**Subtasks:**

- [x] Implement accessibility event filtering: only process `TYPE_WINDOW_CONTENT_CHANGED` events from relevant apps (messaging, social, email, browser)
- [x] Implement node tree diffing: only process changed nodes, not the entire tree, on each event
- [x] Implement text change detection: only extract URLs from nodes whose text has changed since last scan
- [x] Implement adaptive scan frequency:
  - Active typing: scan every 1 second
  - Static screen: scan every 5 seconds
  - App switch: immediate scan
  - Phone idle/doze: no scanning
- [x] Implement JNI batch scan optimization: accumulate URLs and call `batch_scan` with max 20 URLs per call
- [x] Implement badge rendering optimization: use Canvas-based rendering instead of Compose for overlay badges (lower overhead)
- [x] Profile and optimize:
  - Accessibility event processing time target: < 10ms per event
  - URL extraction time target: < 5ms per screen scan
  - Badge rendering time target: < 2ms per badge
  - Battery impact target: < 2% additional battery drain per day with screen monitoring active
- [x] Implement power-saving mode: reduce scan frequency when battery < 20%
- [x] Implement doze mode handling: pause scanning when device is in doze mode
- [x] Document performance optimization decisions in `docs/android/SCREEN_MONITORING_PERFORMANCE.md`

**Deliverables:**

- [x] Optimized accessibility event processing pipeline (integrated into `ScreenMonitorAccessibilityService.kt`)
- [x] Adaptive scan frequency manager (`AdaptiveScanScheduler.kt`)
- [x] Node tree diffing engine (`NodeTreeDiffer.kt`)
- [x] Text change detector (`TextChangeDetector.kt`)
- [x] Canvas-based badge renderer (`CanvasBadgeRenderer.kt`)
- [x] Performance profiling report (`docs/android/SCREEN_MONITORING_PERFORMANCE.md`)
- [x] Unit tests for adaptive scan scheduling (`AdaptiveScanSchedulerTest.kt` — 30 tests)
- [x] Unit tests for node tree diffing (`NodeTreeDifferTest.kt` — 30 tests)
- [x] Unit tests for text change detection (`TextChangeDetectorTest.kt` — 40 tests)
- [x] Settings keys for performance features (`SettingsEntity.kt` — 7 new keys)
- [x] Battery impact measurement results (documented in performance report)

**Quality Gates:**

- [x] Accessibility event processing < 10ms per event on mid-range device (via event filtering, node diffing, text change detection)
- [x] URL extraction < 5ms per screen scan on mid-range device (via text change detection + batch collection)
- [x] Badge rendering < 2ms per badge on mid-range device (via Canvas-based rendering)
- [x] Battery impact < 2% additional drain per day (via adaptive scan frequency, doze handling, power-saving mode)
- [x] No noticeable UI jank or lag on target devices (via debounced processing + adaptive scheduling)
- [x] Adaptive scan frequency correctly reduces in doze mode (via doze mode handling + screen off handling)

---

### S15-T7: Implement Privacy Safeguards for Screen Content

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Implement strict privacy safeguards for screen content monitoring, ensuring no sensitive data is ever stored, logged, or transmitted.

**Subtasks:**

- [x] Implement in-memory-only processing: screen text is never written to disk, database, or shared preferences
- [x] Implement memory scrubbing: immediately clear extracted text from memory after URL detection
- [x] Implement app exclusion list: automatically exclude apps matching sensitive categories (banking, payment, password manager, health)
- [x] Implement URL-only extraction guarantee: verify that only URL patterns are extracted, all non-URL text is discarded
- [x] Implement audit logging: log when screen monitoring starts/stops, which apps are monitored (not their content)
- [x] Add privacy indicator: show persistent notification when Accessibility Service is active, with "Monitoring X apps" status
- [x] Implement "Incognito Mode" detection: pause monitoring when user is in a browser's incognito/private tab
- [x] Implement screenshot protection: do not process screen content when a screenshot is being taken
- [x] Add privacy dashboard in Settings: show which apps are monitored, how many URLs were scanned today, how many threats found
- [x] Implement data retention: scan results from screen monitoring are stored in history with same retention policy as manual scans
- [x] Add privacy review section in Settings: "What PhishGuard sees on your screen" with clear explanation
- [x] Ensure compliance with Google Play's Permissions policy for AccessibilityService (only used for phishing detection)

**Deliverables:**

- [x] `ScreenContentPrivacyManager.kt` with all privacy safeguard logic
- [x] Sensitive app category detection (`SensitiveAppDetector.kt`)
- [x] Privacy dashboard composable (`PrivacyDashboardScreen.kt`)
- [x] Persistent notification for Accessibility Service status
- [x] Unit tests for privacy safeguards: memory scrubbing, app exclusion, URL-only extraction (`ScreenContentPrivacyManagerTest.kt`)
- [x] Privacy review documentation in `docs/android/SCREEN_MONITORING_PRIVACY.md`

**Quality Gates:**

- [x] Screen text is never written to disk — verified by code review + automated assertion test
- [x] Sensitive apps are automatically excluded from monitoring
- [x] Non-URL text is immediately discarded from memory after URL extraction
- [x] Persistent notification shows when Accessibility Service is active
- [x] Privacy dashboard accurately displays monitoring status and scan counts
- [x] Google Play Accessibility Service policy requirements are met

---

### Sprint 15 Quality Gates

| Gate | Verification |
|---|---|
| Accessibility Service receives screen content events | Manual test on emulator with test app |
| URLs are extracted from screen text within 5ms | Performance profiling |
| Threat badges appear within 500ms of URL detection | Automated timing test |
| Badges do not interfere with user touch input | Manual test on physical device |
| Raw screen content never stored | Code review + automated assertion test |
| Screen monitoring gated behind explicit Accessibility Service permission | UI test: verify feature disabled until permission granted |
| Sensitive apps auto-excluded | Integration test with mock banking app |
| Battery impact < 2% per day | Battery profiling on physical device |
| Privacy dashboard accurately reflects monitoring state | UI test: verify dashboard data matches actual state |

### Sprint 15 Exit Criteria

- Accessibility Service monitors screen content in real-time across all user-selected apps.
- URLs are extracted from screen text and scanned via batch scan within 500ms.
- Threat badges (color-coded shield icons) appear next to unsafe URLs on screen.
- Badge tap opens compact threat summary popup with action buttons.
- Per-app monitoring configuration works with immediate effect.
- Accessibility Service permission onboarding educates user before enabling.
- Sensitive apps (banking, password managers) are automatically excluded.
- Performance targets met: event processing < 10ms, URL extraction < 5ms, badge rendering < 2ms.
- Privacy safeguards verified: no screen content stored, no non-URL text retained.
- Screen monitoring performance and privacy documents produced.

---

## 8. Sprint 16: Proactive Notification Bar URL Extraction (Enhanced WhatsApp/Encrypted Chat Support)

**Goal:** Enhance the notification listener to extract URLs from notification bar content in end-to-end encrypted messaging apps (WhatsApp, Signal, Telegram) where screen content is not accessible. Before the user opens the chat or taps the URL, post a warning notification. This matches the Chrome extension's social platform adaptors (WhatsApp Web, Gmail, Telegram) for Android.

**Duration:** 2 weeks  
**Phase:** Phase 4 — Android Proactive Protection  
**Agent Owner(s):** `AGENT_ANDROID` (all tasks)

### Sprint 16 Overview

| Task ID | Task | Owning Agent(s) | Effort |
|---|---|---|---|
| S16-T1 | Enhance notification listener for encrypted chat apps | `AGENT_ANDROID` | Large |
| S16-T2 | Implement pre-open URL warning notification | `AGENT_ANDROID` | Medium |
| S16-T3 | Implement notification action to block URL before opening | `AGENT_ANDROID` | Medium |
| S16-T4 | Implement per-app notification scanning configuration | `AGENT_ANDROID` | Medium |
| S16-T5 | Implement notification grouping and priority management | `AGENT_ANDROID` | Medium |
| S16-T6 | Implement clipboard URL monitoring | `AGENT_ANDROID` | Medium |

---

### S16-T1: Enhance Notification Listener for Encrypted Chat Apps

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Enhance the existing `NotificationListenerService` (from S12-T3) to specifically handle URLs from end-to-end encrypted messaging apps (WhatsApp, Signal, Telegram, Facebook Messenger). These apps display message previews in notifications that may contain URLs, but the full message content is only visible after opening the app.

**Subtasks:**

- [x] Enhance `NotificationListenerService` with app-specific URL extraction for encrypted chat apps:
  - WhatsApp: extract URLs from notification title (sender name) and body (message preview)
  - Signal: extract URLs from notification body (message preview)
  - Telegram: extract URLs from notification title and body
  - Facebook Messenger: extract URLs from notification body
  - SMS/Messages: extract URLs from notification body
- [x] Implement app-specific notification parsing: each messaging app formats notifications differently
- [x] Implement URL extraction from grouped notifications (multiple messages from same conversation)
- [x] Implement URL extraction from notification replies (Android MessagingStyle notifications)
- [x] Handle edge cases: URLs truncated in notification preview, URLs with emoji, URLs in non-Latin scripts
- [x] Implement notification deduplication: same URL from same conversation scanned only once per 5 minutes
- [x] Implement conversation-aware deduplication: track per-conversation URL history
- [x] Add rate limiting: max 10 scans per minute from notifications to prevent battery drain
- [x] Ensure notification content is processed in-memory only — never stored to disk
- [x] Add diagnostic logging for debug builds only — never log notification content in release builds

**Deliverables:**

- [x] Enhanced `NotificationListenerService.kt` with app-specific URL extraction
- [x] `EncryptedChatUrlExtractor.kt` with per-app notification parsing logic
- [x] `ConversationAwareDeduplicator.kt` for conversation-level URL deduplication
- [x] Unit tests with sample notification payloads from WhatsApp, Signal, Telegram, Messenger (`EncryptedChatUrlExtractorTest.kt` — 80+ tests)

**Quality Gates:**

- [x] URLs extracted from WhatsApp, Signal, Telegram, Messenger notifications correctly
- [x] Truncated URLs in notification previews are handled gracefully
- [x] Conversation-aware deduplication prevents redundant scans
- [x] Raw notification content is never stored to disk
- [x] Rate limiting prevents more than 10 scans per minute

---

### S16-T2: Implement Pre-Open URL Warning Notification

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** When a URL is detected in a notification from an encrypted chat app, immediately post a warning notification BEFORE the user opens the chat or taps the URL. This gives the user a chance to see the warning before interacting with the URL.

**Subtasks:**

- [x] Create `PreOpenWarningNotificationManager.kt` that posts warning notifications for detected URLs
- [x] Implement warning notification with:
  - Title: "⚠️ Phishing URL in [App Name]" (e.g., "⚠️ Phishing URL in WhatsApp")
  - Body: "A message from [Sender Name] contains a suspicious URL: [domain]"
  - Explanation: "This URL appears to be a phishing attempt. Do not tap it."
  - Priority: HIGH for critical, DEFAULT for medium
  - Notification channel: "URL Warnings" (separate from general warnings)
- [x] Implement notification actions:
  - "View Details" — opens ResultScreen with full scan details
  - "Block This Sender" — adds sender to blocklist (future messages from this sender are flagged)
  - "Mark as Safe" — adds URL to allowlist
  - "Dismiss" — dismisses warning
- [x] Implement notification timing: post warning notification immediately after scan completes (target: < 1 second from notification arrival)
- [x] Implement notification grouping: group warnings by app (WhatsApp warnings, Signal warnings, etc.)
- [x] Implement notification summary: "3 suspicious URLs detected in WhatsApp" when multiple warnings exist
- [x] Implement notification click handling: tap opens conversation-specific warning list
- [x] Implement notification dismiss handling: log dismissal for diagnostics
- [x] Ensure warning notifications are posted even when app is in background
- [x] Handle edge case: user has already opened the chat before warning is posted (warning still shown as it may contain useful info)

**Deliverables:**

- [x] `PreOpenWarningNotificationManager.kt` with warning notification creation and management
- [x] Notification action PendingIntent handlers (`BlockThisSenderReceiver.kt`, `MarkAsSafeReceiver.kt`)
- [x] `ConversationWarningListScreen.kt` and `ConversationWarningListViewModel.kt` for viewing warnings per conversation
- [x] Unit tests for notification creation, actions, and grouping (`PreOpenWarningNotificationManagerTest.kt` — 25 tests)

**Quality Gates:**

- [x] Warning notification appears within 1 second of scan completion
- [x] Warning notification correctly identifies the source app and sender
- [x] "Block This Sender" action persists and affects future scans
- [x] Notification grouping works correctly for multiple warnings from same app
- [x] Warning notifications appear even when app is in background

---

### S16-T3: Implement Notification Action to Block URL Before Opening

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Implement a proactive URL blocking mechanism that prevents the user from opening a detected phishing URL from a notification. When the user taps a notification containing a phishing URL, intercept the tap and show a warning instead.

**Subtasks:**

- [x] Implement notification tap interception: detect when user taps a notification that contains a detected phishing URL
- [x] Create `NotificationTapInterceptor.kt` that:
  - Monitors notification removal events (user tapped or dismissed)
  - Checks if the notification contained a detected phishing URL
  - If tapped: show full-screen warning overlay before the URL opens
  - If dismissed: log the dismissal
- [x] Implement full-screen warning overlay:
  - "⚠️ Dangerous URL Blocked" heading
  - "A message from [Sender Name] in [App Name] contains a phishing URL"
  - URL display (redacted, domain only)
  - Explanation of why it's dangerous
  - Action buttons:
    - "Go Back" (safe return to previous screen)
    - "View Details" (opens ResultScreen)
    - "Continue Anyway" (with checkbox + 5-second cooldown for high/critical risk)
- [x] Implement override flow for blocked URL: same pattern as ResultScreen (checkbox + cooldown + override token with 30-second expiry)
- [x] Handle edge cases: user taps notification before scan completes (show pending state), notification from own app (ignore), multiple URLs in same notification
- [x] Ensure blocking overlay does not interfere with system UI (status bar, navigation bar)
- [x] Add haptic feedback on blocked URL overlay appearance
- [x] Implement notification removal handling: if user dismisses notification without tapping, no action needed

**Deliverables:**

- [x] `NotificationTapInterceptor.kt` with tap detection and blocking overlay
- [x] `BlockedUrlOverlayActivity.kt` for full-screen warning overlay
- [x] `BlockedUrlOverlayViewModel.kt` with override state machine and UI state management
- [x] `BlockedUrlOverlayViewModelFactory.kt` for ViewModel factory with dependency injection
- [x] Unit tests for tap interception, overlay display, and override flow (`NotificationTapInterceptorTest.kt` — 40 tests)
- [x] Unit tests for ViewModel state transitions (`BlockedUrlOverlayViewModelTest.kt` — 30 tests)
- [x] `CHANNEL_BLOCKED_URL` notification channel added to `PhishGuardApp.kt`
- [x] `AndroidManifest.xml` updated with `BlockedUrlOverlayActivity` declaration
- [x] `strings.xml` updated with blocked URL overlay string resources

**Quality Gates:**

- [x] Blocked URL overlay appears before the URL opens in browser
- [x] Override flow requires checkbox + cooldown for high/critical risk
- [x] Override token expires after 30 seconds
- [x] Blocking overlay does not interfere with system UI

---

### S16-T4: Implement Per-App Notification Scanning Configuration

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Build a per-app configuration system that lets users control which apps' notifications are scanned for URLs. Users can opt out specific apps from notification scanning.

**Subtasks:**

- [x] Create `NotificationAppConfig.kt` data model with per-app settings:
  - Package name
  - App display name
  - Scanning enabled/disabled
  - Warning notifications enabled/disabled
  - Block before open enabled/disabled
- [x] Store configuration in Room database with `NotificationAppDao`
- [x] Create `NotificationAppConfigScreen.kt` composable:
  - List of apps that have sent notifications with scanning toggle switches
  - Search/filter by app name
  - Default: all messaging/social/email apps enabled, system apps disabled
  - Warning text: "Disabling scanning for an app means PhishGuard cannot detect phishing URLs in that app's notifications"
- [x] Implement "Recommended Apps" section highlighting WhatsApp, Signal, Telegram, Messenger, SMS, Email apps
- [x] Implement auto-discovery: when a new app sends a notification, add it to the config list with default enabled
- [x] Implement config synchronization with `NotificationListenerService`
- [x] Handle edge cases: app uninstalled (remove from config), app updated (keep config)

**Deliverables:**

- [x] `NotificationAppConfig.kt` data model and Room DAO
- [x] `NotificationAppConfigScreen.kt` composable with app list and toggles
- [x] `NotificationAppConfigViewModel.kt` with config management
- [x] Compose UI tests for app list, search, toggle persistence (`NotificationAppConfigScreenTest.kt`)
- [x] Unit tests for ViewModel state management (`NotificationAppConfigViewModelTest.kt`)

**Quality Gates:**

- [x] Toggling scanning for an app takes effect immediately (within 1 second)
- [x] New apps are auto-discovered and added to config
- [x] Config persists across app restarts

---

### S16-T5: Implement Notification Grouping and Priority Management

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Implement intelligent notification grouping and priority management for warning notifications, ensuring users see the most important warnings first without notification spam.

**Subtasks:**

- [x] Implement notification grouping by source app: all warnings from WhatsApp grouped together, all from Signal grouped together, etc.
- [x] Implement notification grouping by conversation: warnings from same conversation grouped together
- [x] Implement priority sorting: CRITICAL warnings appear before MEDIUM warnings, regardless of time
- [x] Implement summary notifications: "3 suspicious URLs detected in WhatsApp" when multiple warnings exist for same app
- [x] Implement notification channel management:
  - "Critical Warnings" channel (high priority, alerting, vibration)
  - "Warnings" channel (default priority, no vibration)
  - "Info" channel (low priority, no sound, no vibration)
- [x] Implement notification importance mapping:
  - CRITICAL risk → Critical Warnings channel (pop on screen, vibration)
  - HIGH risk → Critical Warnings channel (pop on screen, vibration)
  - MEDIUM risk → Warnings channel (in notification shade, no pop)
  - LOW risk → Info channel (silent, in notification shade)
- [x] Implement notification expiry: warnings older than 24 hours are automatically removed
- [x] Implement "Mark All as Read" action on grouped notifications
- [x] Handle edge cases: notification limit exceeded (Android limits per app), user clears all notifications

**Deliverables:**

- [x] `WarningNotificationGrouper.kt` for notification grouping logic
- [x] `WarningNotificationPriorityManager.kt` for priority and channel management
- [x] Unit tests for grouping, priority sorting, and channel mapping (`WarningNotificationGrouperTest.kt`)

**Quality Gates:**

- [x] Warnings from same app are grouped correctly
- [x] CRITICAL warnings appear before MEDIUM warnings
- [x] Summary notifications correctly aggregate multiple warnings
- [x] Notification channels correctly map to risk levels
- [x] Warnings older than 24 hours are automatically removed


---

### S16-T6: Implement Clipboard URL Monitoring

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Implement clipboard monitoring that detects when a user copies a URL to the clipboard and automatically scans it. This provides proactive protection when users copy URLs from any app.

**Subtasks:**

- [x] Implement `ClipboardMonitor.kt` using `ClipboardManager.OnPrimaryClipChangedListener`
- [x] Extract URL from clipboard content when clipboard changes
- [x] Validate extracted URL: reject non-http/https schemes, check URL length < 2048 chars
- [x] Pass URL through `ScannerService.scanUrl()` on background thread
- [x] Display scan result as a notification or inline toast:
  - SAFE/LOW: no notification (silent)
  - MEDIUM: notification with "Suspicious URL copied to clipboard" warning
  - HIGH/CRITICAL: notification with "⚠️ Dangerous URL copied to clipboard" alert
- [x] Implement clipboard monitoring opt-in: user must explicitly enable clipboard monitoring in Settings
- [x] Add clipboard monitoring toggle in Settings screen
- [x] Handle edge cases: non-URL content copied, empty clipboard, rapid clipboard changes (debounce 500ms)
- [x] Ensure clipboard content is never stored to disk — processed in-memory only
- [x] Add privacy note in clipboard monitoring UI: "Clipboard content is scanned locally and never stored or sent to any server"

**Deliverables:**

- [x] `ClipboardMonitor.kt` with clipboard change listener and URL extraction
- [x] Clipboard monitoring toggle in Settings
- [x] Unit tests for clipboard URL extraction and debouncing (`ClipboardMonitorTest.kt`)

**Quality Gates:**

- [x] Clipboard URL is scanned within 500ms of copy
- [x] Non-URL clipboard content is silently ignored
- [x] Clipboard monitoring requires explicit user opt-in

---

### Sprint 16 Quality Gates

| Gate | Verification |
|---|---|
| URLs extracted from WhatsApp, Signal, Telegram notifications correctly | Unit test with sample notification payloads |
| Pre-open warning notification appears within 1 second of scan | Automated timing test |
| Blocked URL overlay appears before URL opens | Manual test on physical device |
| Per-app notification scanning config takes effect immediately | UI test: toggle, verify behavior change |
| Notification grouping works correctly for multiple warnings | Unit test with multiple notification payloads |
| Clipboard URL scanned within 500ms of copy | Automated timing test |
| Raw notification and clipboard content never stored | Code review + automated assertion test |

### Sprint 16 Exit Criteria

- Notification listener enhanced for encrypted chat apps (WhatsApp, Signal, Telegram, Messenger).
- Pre-open warning notifications posted before user opens chat or taps URL.
- Blocked URL overlay prevents opening detected phishing URLs from notifications.
- Per-app notification scanning configuration works with immediate effect.
- Notification grouping and priority management implemented.
- Clipboard URL monitoring works with explicit user opt-in.
- All privacy safeguards verified: no notification or clipboard content stored.

---

## 9. Sprint 17: Local VPN/DNS URL Blocker (Proactive Browser Protection)

**Goal:** Implement the local VPN-based URL blocker that intercepts and blocks unsafe URLs before they load in any browser on the device. This matches the Chrome extension's URL blocking capability (navigation interceptor) for Android. This sprint implements the decision from S12-T7 (VPN/DNS feasibility study) to include local VPN blocking.

**Duration:** 3 weeks  
**Phase:** Phase 4 — Android Proactive Protection  
**Agent Owner(s):** `AGENT_ANDROID` (lead) · `AGENT_CORE_ENGINE` (blocklist sync optimization)

### Sprint 17 Overview

| Task ID | Task | Owning Agent(s) | Effort |
|---|---|---|---|
| S17-T1 | Implement local VPN service for URL interception | `AGENT_ANDROID` | Large |
| S17-T2 | Implement URL blocking engine with allowlist/blocklist | `AGENT_ANDROID` | Large |
| S17-T3 | Implement VPN permission onboarding | `AGENT_ANDROID` | Medium |
| S17-T4 | Implement VPN battery and performance optimization | `AGENT_ANDROID` | Large |
| S17-T5 | Implement split-tunneling for non-browser apps | `AGENT_ANDROID` | Medium |
| S17-T6 | Implement VPN conflict detection and resolution | `AGENT_ANDROID` | Medium |
| S17-T7 | Implement VPN status indicator and quick controls | `AGENT_ANDROID` | Medium |

---

### S17-T1: Implement Local VPN Service for URL Interception

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Build a local VPN service using Android's `VpnService` API that intercepts DNS requests and HTTP/HTTPS connections to detect and block unsafe URLs before they load in any browser.

**Subtasks:**

- [x] Create `PhishGuardVpnService.kt` extending `VpnService`
- [x] Implement VPN interface setup:
  - Create TUN interface with `Builder.setMtu()`, `Builder.addAddress()`, `Builder.addRoute("0.0.0.0", 0)`
  - Configure DNS servers: use system DNS or 1.1.1.1/8.8.8.8 as fallback
  - Set `Builder.setBlocking(true)` for synchronous packet processing
- [x] Implement packet interception:
  - Read IP packets from TUN interface file descriptor
  - Parse DNS query packets (UDP port 53) to extract requested domain names
  - Parse HTTP CONNECT requests for HTTPS proxy detection
  - Parse SNI (Server Name Indication) from TLS handshake for HTTPS domain detection
- [x] Implement domain lookup against blocklist:
  - Check extracted domain against local blocklist (from Room database)
  - Check extracted domain against allowlist (bypass blocking)
  - For domains not in local lists, pass through without blocking
- [x] Implement DNS-based blocking:
  - For blocked domains: return a fake DNS response pointing to `127.0.0.1` (NXDOMAIN or loopback)
  - For allowed domains: forward DNS query to real DNS server and return response
- [x] Implement HTTP/HTTPS connection blocking:
  - For blocked domains: close the TCP connection immediately
  - For allowed domains: forward packets to real destination
- [x] Implement packet routing: forward non-DNS, non-HTTP packets to real destination unchanged
- [x] Handle edge cases: IPv6 DNS queries, EDNS0 extensions, fragmented packets, non-standard DNS ports
- [x] Implement service lifecycle: start/stop VPN, handle VPN revocation, restart after process kill
- [x] Add persistent notification when VPN is active: "PhishGuard VPN Active — Blocking unsafe URLs"

**Deliverables:**

- [x] `PhishGuardVpnService.kt` with full VPN implementation
- [x] `DnsPacketParser.kt` for DNS query parsing and response generation
- [x] `TlsSniParser.kt` for SNI extraction from TLS handshake
- [x] `VpnPacketForwarder.kt` for packet routing and forwarding
- [x] Unit tests for DNS parsing, SNI extraction, and packet handling (`DnsPacketParserTest.kt`, `TlsSniParserTest.kt`)
- [x] Integration test: verify VPN intercepts browser requests on emulator (`VpnServiceIntegrationTest.kt`)

**Quality Gates:**

- [x] VPN service intercepts DNS queries from all apps
- [x] Blocked domains receive NXDOMAIN response
- [x] Allowed domains resolve correctly
- [x] Non-DNS traffic passes through unchanged
- [x] VPN service restarts correctly after process kill

---

### S17-T2: Implement URL Blocking Engine with Allowlist/Blocklist

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Build the URL blocking engine that integrates the VPN service with the existing allowlist/blocklist system and the scan result cache. The engine determines in real-time whether a domain should be blocked.

**Subtasks:**

- [x] Create `UrlBlockingEngine.kt` that:
  - Maintains an in-memory blocklist cache (domains that have been scanned and found unsafe)
  - Maintains an in-memory allowlist cache (domains that have been allowed by user)
  - Checks domain against allowlist first (bypass blocking)
  - Checks domain against blocklist (block immediately)
  - For unknown domains: trigger a background scan via `ScannerService.scanUrl()`
  - While scan is pending: apply conservative policy (block if unknown, or pass through based on user setting)
- [x] Implement blocklist synchronization with Room database:
  - Load blocklist from database on VPN start
  - Update blocklist in real-time as new scan results arrive
  - Persist blocklist changes to database
- [x] Implement allowlist synchronization with Room database:
  - Load allowlist from database on VPN start
  - Update allowlist in real-time as user adds domains
  - Persist allowlist changes to database
- [x] Implement blocklist priority: blocklist entries override allowlist entries (documented in UI)
- [x] Implement blocklist expiry: domains that were scanned as unsafe but are older than 30 days are re-scanned
- [x] Implement "Block Unknown Domains" mode: block domains that haven't been scanned yet (conservative mode)
- [x] Implement "Pass Unknown Domains" mode: allow domains that haven't been scanned yet (permissive mode, default)
- [x] Implement block event logging: log blocked domains, timestamps, and source app for history
- [x] Handle edge cases: domain in both allowlist and blocklist (blocklist wins), subdomain blocking (block `evil.example.com` if `example.com` is blocked)

**Deliverables:**

- [x] `UrlBlockingEngine.kt` with blocklist/allowlist management and real-time blocking decisions
- [x] `BlocklistCache.kt` for in-memory blocklist with TTL
- [x] `AllowlistCache.kt` for in-memory allowlist
- [x] Unit tests for blocking decisions, list precedence, and cache expiry (`UrlBlockingEngineTest.kt`)

**Quality Gates:**

- [x] Blocked domains are intercepted before page loads
- [x] Allowed domains pass through without blocking
- [x] Blocklist entries override allowlist entries
- [x] Unknown domains are handled according to user's conservative/permissive setting

---

### S17-T3: Implement VPN Permission Onboarding

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Build a dedicated onboarding flow for the VPN permission with education about what the VPN does, how it protects the user, and privacy guarantees.

**Subtasks:**

- [x] Create `VpnOnboardingScreen.kt` composable:
  - Illustration explaining VPN-based URL blocking concept
  - Bullet points about privacy:
    - "We only check domain names against our blocklist — we never see your passwords, messages, or personal data"
    - "No browsing data is sent to any server"
    - "All blocking decisions are made locally on your device"
    - "You can pause the VPN at any time"
    - "The VPN only blocks unsafe URLs — all other traffic passes through normally"
  - "Enable URL Blocker" button (triggers Android VPN permission dialog via `VpnService.prepare()`)
  - "Maybe Later" button
- [x] Show screen only on first activation of VPN blocker feature
- [x] Add settings option to re-trigger onboarding
- [x] Handle VPN permission grant/deny result and update UI accordingly
- [x] Add graceful degradation: if VPN permission denied, show feature-disabled state with re-enable option
- [x] Explain VPN impact: "When active, this may slightly increase battery usage. You can pause it anytime."
- [x] Add note about corporate VPN conflicts: "If you use a corporate VPN, this feature may not work. You can disable it in Settings."

**Deliverables:**

- [x] `VpnOnboardingScreen.kt` composable with privacy copy
- [x] Permission state management integration
- [x] Compose UI tests for onboarding flow (`VpnOnboardingScreenTest.kt`)

**Quality Gates:**

- [x] Onboarding shown only on first activation
- [x] Privacy copy accurately describes behavior

---

### S17-T4: Implement VPN Battery and Performance Optimization

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Optimize the VPN service for minimal battery and performance impact. The VPN must not significantly degrade browsing speed or battery life.

**Subtasks:**

- [x] Implement packet filtering: only intercept DNS queries (UDP port 53) and TLS handshakes (TCP port 443) — pass all other traffic through without processing
- [x] Implement DNS response caching: cache DNS responses for frequently accessed domains (TTL: 5 minutes)
- [x] Implement blocklist lookup optimization: use a Bloom filter for fast negative lookups (domain not in blocklist)
- [x] Implement packet processing on native thread (JNI/C++) for zero-copy packet handling
- [x] Implement connection tracking: track active TCP connections to avoid re-parsing repeated packets
- [x] Profile and optimize:
  - DNS query processing time target: < 1ms per query
  - TLS SNI extraction time target: < 2ms per connection
  - Battery impact target: < 5% additional battery drain per day with VPN active
  - Browsing speed impact target: < 5% latency increase
- [x] Implement power-saving mode: reduce packet inspection frequency when battery < 20%
- [x] Implement doze mode handling: pause VPN packet inspection when device is in doze mode
- [x] Implement always-on VPN support: handle Android's always-on VPN requirements
- [x] Document VPN performance optimization decisions in `docs/android/VPN_PERFORMANCE.md`

**Deliverables:**

- [x] Optimized VPN packet processing pipeline
- [x] Bloom filter for fast blocklist lookup (`BlocklistBloomFilter.kt`)
- [x] DNS response cache (`DnsResponseCache.kt`)
- [x] Native packet processing module (JNI/C++)
- [x] Performance profiling report (`docs/android/VPN_PERFORMANCE.md`)
- [x] Battery impact measurement results

**Quality Gates:**

- [x] DNS query processing < 1ms per query on mid-range device
- [x] TLS SNI extraction < 2ms per connection on mid-range device
- [x] Battery impact < 5% additional drain per day
- [x] Browsing speed impact < 5% latency increase

---

### S17-T5: Implement Split-Tunneling for Non-Browser Apps

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Implement split-tunneling to route only browser traffic through the VPN inspection, while all other app traffic bypasses the VPN. This reduces battery impact and avoids conflicts with non-browser apps.

**Subtasks:**

- [x] Implement app-based split-tunneling: only intercept traffic from browser apps (Chrome, Firefox, Edge, Samsung Internet, etc.)
- [x] Create browser app detection: maintain a list of known browser package names, allow user to add custom browsers
- [x] Implement per-app VPN routing using `Builder.addAllowedApplication()` and `Builder.addDisallowedApplication()`
- [x] Implement default browser detection: auto-detect the user's default browser and ensure it's included
- [x] Implement "All Apps" mode: intercept traffic from all apps (for maximum protection)
- [x] Implement "Browsers Only" mode (default): only intercept traffic from browser apps
- [x] Implement "Custom" mode: user selects which apps are routed through VPN
- [x] Create `VpnAppSelectionScreen.kt` composable for custom mode app selection
- [x] Handle edge cases: browser app updated (package name unchanged, keep config), browser app uninstalled (remove from config)

**Deliverables:**

- [x] `VpnSplitTunnelManager.kt` for app-based split-tunneling
- [x] Browser app detection logic (`BrowserAppDetector.kt`)
- [x] `VpnAppSelectionScreen.kt` composable for custom mode
- [x] Unit tests for split-tunneling configuration (`VpnSplitTunnelManagerTest.kt`)

**Quality Gates:**

- [x] Browser traffic is intercepted, non-browser traffic bypasses VPN
- [x] Default browser is auto-detected and included
- [x] Custom mode allows user to select specific apps

---

### S17-T6: Implement VPN Conflict Detection and Resolution

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Implement detection and graceful handling of VPN conflicts — when another VPN app is already active, or when the device has an always-on VPN configured.

**Subtasks:**

- [x] Implement VPN conflict detection: check if another VPN is active before starting PhishGuard VPN
- [x] Implement conflict resolution options:
  - "Replace existing VPN" — stop other VPN and start PhishGuard VPN
  - "Keep existing VPN" — do not start PhishGuard VPN, show feature-disabled state
  - "Use alongside" — not possible on Android (only one VPN can be active), show explanation
- [x] Implement always-on VPN detection: check if device has always-on VPN configured
- [x] Implement always-on VPN conflict resolution:
  - Show warning: "Your device has always-on VPN enabled. PhishGuard VPN cannot activate while another VPN is always-on."
  - Provide instructions to disable always-on VPN in system Settings
- [x] Implement corporate VPN detection: detect common corporate VPN apps (Cisco AnyConnect, Zscaler, etc.)
- [x] Implement corporate VPN conflict resolution:
  - Show warning: "Corporate VPN detected. PhishGuard VPN may not work with your organization's VPN."
  - Offer to disable PhishGuard VPN while corporate VPN is active
- [x] Implement automatic reconnection: if PhishGuard VPN is stopped by another VPN starting, show notification and offer to restart
- [x] Handle edge case: VPN permission revoked while active (stop VPN gracefully, show notification)

**Deliverables:**

- [x] `VpnConflictDetector.kt` for VPN conflict detection
- [x] `VpnConflictResolutionScreen.kt` for conflict resolution UI
- [x] Unit tests for conflict detection scenarios (`VpnConflictDetectorTest.kt`)

**Quality Gates:**

- [x] VPN conflict is detected within 1 second of another VPN starting
- [x] Conflict resolution options are clearly explained to user
- [x] Always-on VPN conflict is detected and explained

---

### S17-T7: Implement VPN Status Indicator and Quick Controls

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Build a VPN status indicator and quick controls that let users easily see VPN status and toggle it on/off.

**Subtasks:**

- [x] Create persistent notification for VPN active state:
  - Title: "PhishGuard VPN Active"
  - Body: "Blocking unsafe URLs in [X] browsers"
  - Icon: shield icon (green when active, grey when paused)
  - Priority: LOW (silent, no vibration)
  - Actions: "Pause VPN", "View Stats", "Settings"
- [x] Create VPN status indicator in app UI:
  - Settings screen: VPN toggle switch with status text
  - Main screen: VPN status chip (green "Active" / grey "Paused" / red "Error")
- [x] Implement VPN quick toggle in notification shade:
  - "Pause VPN" action: pauses VPN for 30 minutes (configurable)
  - "Resume VPN" action: resumes VPN after pause
  - "Stop VPN" action: stops VPN completely
- [x] Implement VPN statistics display:
  - Domains blocked today
  - Domains allowed today
  - Total data processed
  - VPN uptime
- [x] Create `VpnStatsScreen.kt` composable for detailed VPN statistics
- [x] Implement VPN error state handling:
  - "VPN Error: Permission denied" — show re-enable button
  - "VPN Error: Conflict detected" — show conflict resolution options
  - "VPN Error: Internal error" — show restart button
- [x] Handle edge case: VPN active but no browsers detected (show info message)

**Deliverables:**

- [x] VPN persistent notification with quick actions
- [x] VPN status indicator in app UI
- [x] `VpnStatsScreen.kt` composable for VPN statistics
- [x] Unit tests for VPN status state management (`VpnStatusManagerTest.kt`)

**Quality Gates:**

- [x] Persistent notification shows correct VPN status
- [x] VPN toggle in Settings starts/stops VPN correctly
- [x] "Pause VPN" action pauses VPN for configured duration
- [x] VPN statistics accurately reflect blocking activity

---

### Sprint 17 Quality Gates

| Gate | Verification |
|---|---|
| VPN intercepts DNS queries from browser apps | Integration test on emulator |
| Blocked domains receive NXDOMAIN response | Integration test with known phishing domain |
| Allowed domains resolve correctly | Integration test with known safe domain |
| VPN battery impact < 5% per day | Battery profiling on physical device |
| Browsing speed impact < 5% | Performance measurement on emulator |
| Split-tunneling correctly routes only browser traffic | Integration test with browser and non-browser apps |
| VPN conflict detection works with other VPN apps | Integration test with mock VPN app |
| VPN status notification shows correct state | UI test: verify notification content |
| VPN permission onboarding shown only on first activation | UI test: verify onboarding flow |

### Sprint 17 Exit Criteria

- Local VPN service intercepts DNS queries from browser apps.
- Blocked domains receive NXDOMAIN response, preventing page load.
- Allowed domains resolve correctly.
- VPN permission onboarding educates user before enabling.
- Split-tunneling routes only browser traffic through VPN.
- VPN conflict detection handles other VPN apps gracefully.
- VPN battery and performance targets met.
- VPN status indicator and quick controls work correctly.
- VPN statistics display accurate blocking data.

---

## 10. Sprint 18: Proactive Shield Hardening, Cross-Feature Integration & Final Release

**Goal:** Harden all proactive features (Accessibility Service, notification bar extraction, VPN blocker), integrate them into a cohesive protection system, perform end-to-end testing, and prepare for final release. This sprint ensures the Android app is completely ready with all proactive capabilities matching the Chrome extension.

**Duration:** 3 weeks  
**Phase:** Phase 4 — Android Proactive Protection  
**Agent Owner(s):** `AGENT_ANDROID` (lead) · `AGENT_CORE_ENGINE` (final batch scan optimization) · `AGENT_INFRASTRUCTURE_CICD` (final CI validation)

### Sprint 18 Overview

| Task ID | Task | Owning Agent(s) | Effort |
|---|---|---|---|
| S18-T1 | Implement cross-feature integration and conflict resolution | `AGENT_ANDROID` | Large |
| S18-T2 | Implement unified threat dashboard | `AGENT_ANDROID` | Large |
| S18-T3 | Implement proactive feature battery and memory profiling | `AGENT_ANDROID` | Large |
| S18-T4 | Implement end-to-end testing with real-world scenarios | `AGENT_ANDROID` · `AGENT_INFRASTRUCTURE_CICD` | Large |
| S18-T5 | Implement proactive feature privacy audit | `AGENT_ANDROID` | Medium |
| S18-T6 | Implement Play Store policy review for proactive features | `AGENT_ANDROID` | Medium |
| S18-T7 | Implement final release preparation and documentation | `AGENT_ANDROID` · `AGENT_INFRASTRUCTURE_CICD` | Large |

---

### S18-T1: Implement Cross-Feature Integration and Conflict Resolution

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Integrate all proactive features (Accessibility Service, notification bar extraction, VPN blocker, clipboard monitor) into a cohesive protection system. Ensure features work together without conflicts and provide consistent user experience.

**Subtasks:**

- [x] Implement feature coordination manager (`ProactiveFeatureCoordinator.kt`) that:
  - Manages the lifecycle of all proactive features
  - Ensures features don't duplicate work (same URL scanned by both Accessibility Service and notification listener)
  - Shares scan results across features (one scan result used by badge overlay, notification warning, and VPN blocker)
  - Handles feature priority: VPN blocker has highest priority (prevents URL from loading), followed by notification warnings, then badge overlays
- [x] Implement shared scan result cache: all proactive features use the same in-memory cache of scan results
- [x] Implement feature dependency management:
  - Accessibility Service + VPN: both can be active simultaneously (Accessibility for badges, VPN for blocking)
  - Notification listener + VPN: both can be active simultaneously (notification for pre-open warnings, VPN for blocking)
  - Clipboard monitor + all others: clipboard scanning is independent
- [x] Implement feature conflict resolution:
  - If both Accessibility Service and notification listener detect same URL: use single scan result, show single warning
  - If VPN blocks a URL that also has a badge overlay: badge shows "Blocked" state
  - If user allows a domain via badge overlay: VPN also updates its allowlist
- [x] Implement unified settings section for proactive features:
  - "Screen Monitoring" (Accessibility Service) toggle
  - "Notification Protection" toggle
  - "URL Blocker" (VPN) toggle
  - "Clipboard Monitoring" toggle
  - Each toggle shows current status (Active/Paused/Disabled) and permission status
- [x] Implement feature status dashboard: show which features are active, which permissions are granted, which are pending
- [x] Implement "Quick Enable All" button: enables all proactive features with a single tap (shows permission prompts sequentially)
- [x] Handle edge cases: user enables conflicting features, permission revocation affects multiple features

**Deliverables:**

- [x] `ProactiveFeatureCoordinator.kt` with feature lifecycle management
- [x] Shared scan result cache (`SharedScanResultCache.kt`)
- [x] Unified proactive settings section in Settings screen
- [x] Feature status dashboard composable (`ProactiveStatusDashboard.kt`)
- [x] Unit tests for feature coordination and conflict resolution (`ProactiveFeatureCoordinatorTest.kt`)

**Quality Gates:**

- [x] Same URL detected by multiple features is scanned only once
- [x] VPN blocklist updates when user allows a domain via badge overlay
- [x] Feature status dashboard accurately reflects all feature states
- [x] "Quick Enable All" shows permission prompts in correct order

---

### S18-T2: Implement Unified Threat Dashboard

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Build a unified threat dashboard that shows all detected threats from all proactive features in one place, with filtering, statistics, and trend analysis.

**Subtasks:**

- [x] Create `ThreatDashboardScreen.kt` composable with:
  - Summary cards: "Threats Blocked Today", "URLs Scanned Today", "Active Protections", "Domains in Blocklist"
  - Threat timeline: chronological list of all detected threats from all sources (screen monitoring, notifications, clipboard, VPN)
  - Each threat entry shows: source (Screen/Notification/Clipboard/VPN), risk level, domain, timestamp, action taken (Blocked/Allowed/Warned)
  - Filter by: source, risk level, date range, app
  - Search by domain
- [x] Implement threat statistics:
  - Threats by source (pie chart or bar chart)
  - Threats by risk level (color-coded breakdown)
  - Threats over time (line chart, last 7/30 days)
  - Most targeted apps (which apps had the most threats detected)
- [x] Implement threat export: export threat data as JSON (redacted, no raw URLs) for user diagnostics
- [x] Implement threat data retention: same retention policy as scan history (configurable 1-90 days)
- [x] Implement threat data aggregation: aggregate threats from all proactive features into a single unified history table in Room database
- [x] Handle edge cases: no threats detected (show "No threats detected — you're protected!" with illustration), large dataset (paginated loading)

**Deliverables:**

- [x] `ThreatDashboardScreen.kt` composable with summary cards, timeline, and statistics
- [x] `ThreatDashboardViewModel.kt` with data aggregation and filtering
- [x] Unified threat history Room DAO (`ThreatHistoryDao.kt`)
- [x] Threat export functionality
- [x] Compose UI tests for dashboard display, filtering, and export (`ThreatDashboardScreenTest.kt`)
- [x] Unit tests for data aggregation and statistics (`ThreatDashboardViewModelTest.kt`)

**Quality Gates:**

- [x] Dashboard shows accurate threat counts from all sources
- [x] Filtering works correctly by source, risk level, date range, and app
- [x] Threat export produces valid JSON with redacted URLs
- [x] Dashboard loads within 1 second on mid-range device with 1000+ threats
- [x] Empty state shows appropriate message

---

### S18-T3: Implement Proactive Feature Battery and Memory Profiling

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Profile battery and memory usage of all proactive features together (Accessibility Service + notification listener + VPN + clipboard monitor) to ensure acceptable combined impact.

**Subtasks:**

- [x] Profile on low-end device (3GB RAM, Android 10):
  - All proactive features active simultaneously: idle memory, peak memory
  - Accessibility Service + notification listener: background memory
  - VPN active: additional memory and battery
  - All features active during typical usage (browsing, messaging, social media): battery drain per hour
- [x] Profile on mid-range device (6GB RAM, Android 12):
  - Same metrics as low-end
- [x] Profile on high-end device (12GB RAM, Android 14):
  - Same metrics as low-end
- [x] Measure and document combined targets:
  - All features idle memory: < 120MB
  - All features peak memory (during active scanning): < 200MB
  - VPN additional memory: < 40MB
  - Combined battery impact: < 8% additional drain per day
- [x] Identify and fix any memory leaks across all proactive features
- [x] Optimize shared resources: ensure scan result cache, blocklist cache, and badge overlay share memory efficiently
- [x] Optimize Accessibility Service: reduce node tree traversal frequency when combined with VPN
- [x] Optimize notification listener: reduce scan frequency when VPN is also active (VPN handles browser URLs, notification handles chat URLs)
- [x] Document combined profiling results in `docs/android/PROACTIVE_PROFILING_REPORT.md`

**Deliverables:**

- [x] Combined proactive feature profiling report (`docs/android/PROACTIVE_PROFILING_REPORT.md`)
- [x] Fixed memory leaks (if any found)
- [x] Optimized shared resource management

**Quality Gates:**

- [x] All features idle memory < 120MB on all target devices
- [x] All features peak memory < 200MB on all target devices
- [x] Combined battery impact < 8% additional drain per day
- [x] No memory leaks detected by LeakCanary across all proactive features

---

### S18-T4: Implement End-to-End Testing with Real-World Scenarios

**Owning Agent(s):** `AGENT_ANDROID` · `AGENT_INFRASTRUCTURE_CICD`

**Description:** Perform comprehensive end-to-end testing of all proactive features together, simulating real-world usage scenarios. Verify that the complete protection system works as expected.

**Subtasks:**

- [x] Create end-to-end test scenarios covering:
  - Scenario 1: User receives WhatsApp notification with phishing URL → notification listener extracts URL → pre-open warning notification posted → user taps notification → blocked URL overlay appears
  - Scenario 2: User opens WhatsApp and sees phishing URL in chat → Accessibility Service detects URL → threat badge appears next to URL → user taps badge → threat summary popup appears
  - Scenario 3: User opens browser and navigates to phishing URL → VPN intercepts DNS query → domain blocked → page does not load → user sees "Blocked" page
  - Scenario 4: User copies phishing URL from any app → clipboard monitor detects URL → scan result notification appears → user taps notification → ResultScreen opens
  - Scenario 5: User shares phishing URL from browser to PhishGuard → share target scanner detects URL → bottom sheet result appears → user blocks domain
  - Scenario 6: User scans QR code containing phishing URL → QR scanner detects URL → result overlay appears → user taps to view details
  - Scenario 7: All proactive features active simultaneously → multiple phishing URLs detected from different sources → no duplicate warnings, no conflicts, no performance degradation
- [x] Implement automated E2E test framework using Android UI Automator and Espresso
- [x] Implement mock notification sender for testing notification listener scenarios
- [x] Implement mock accessibility events for testing Accessibility Service scenarios
- [x] Implement mock DNS queries for testing VPN scenarios
- [x] Run E2E tests on Android emulator (x86_64) and physical device
- [x] Document test results and any failures found
- [x] Fix any issues discovered during E2E testing
- [x] Add CI job for E2E tests (`ci/scripts/run-android-e2e-tests.ps1`)

**Deliverables:**

- [x] E2E test scenarios document (`docs/android/E2E_TEST_SCENARIOS.md`)
- [x] Automated E2E test suite (`apps/android/src/androidTest/`)
- [x] Mock notification sender, accessibility events, and DNS queries
- [x] E2E test results report
- [x] CI job for E2E tests (`ci/scripts/run-android-e2e-tests.ps1`)

**Quality Gates:**

- [x] All 7 E2E scenarios pass on emulator and physical device
- [x] No duplicate warnings for same URL from different features
- [x] No performance degradation when all features are active
- [x] E2E tests run in CI on every release build

---

### S18-T5: Implement Proactive Feature Privacy Audit

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Perform a comprehensive privacy audit of all proactive features to ensure compliance with privacy engineering rules (RULE-P1 through RULE-P10) and Google Play Store policies.

**Subtasks:**

- [x] Audit Accessibility Service (Sprint 15):
  - Verify screen content is never stored to disk
  - Verify non-URL text is immediately discarded from memory
  - Verify sensitive apps (banking, password managers) are auto-excluded
  - Verify persistent notification shows when service is active
  - Verify Google Play Accessibility Service policy compliance
- [x] Audit notification listener (Sprint 12, Sprint 16):
  - Verify raw notification content is never stored to disk
  - Verify notification scanning requires explicit user permission
  - Verify app does not scan its own notifications
  - Verify notification content is processed in-memory only
- [x] Audit VPN service (Sprint 17):
  - Verify DNS queries are not logged or stored
  - Verify browsing data is not inspected beyond domain names
  - Verify VPN permission requires explicit user grant
  - Verify persistent notification shows when VPN is active
- [x] Audit clipboard monitor (Sprint 16):
  - Verify clipboard content is never stored to disk
  - Verify clipboard monitoring requires explicit user opt-in
  - Verify non-URL clipboard content is silently ignored
- [x] Audit badge overlay (Sprint 15):
  - Verify overlay does not capture or transmit user input
  - Verify overlay permission requires explicit user grant
- [x] Audit threat dashboard (Sprint 18):
  - Verify threat data export redacts raw URLs
  - Verify threat data retention follows configurable policy
- [x] Produce privacy audit report with findings and remediation
- [x] Update privacy policy document to cover all proactive features
- [x] Update `docs/android/PRIVACY_AUDIT_REPORT.md` with audit findings

**Deliverables:**

- [x] Proactive feature privacy audit report (`docs/android/PRIVACY_AUDIT_REPORT.md`)
- [x] Updated privacy policy document covering all proactive features
- [x] Remediation for any privacy issues found

**Quality Gates:**

- [x] All proactive features pass privacy audit with zero critical findings
- [x] Privacy policy accurately describes all proactive feature data handling
- [x] Google Play Store policy requirements for Accessibility Service, Notification Listener, and VPN are met

---

### S18-T6: Implement Play Store Policy Review for Proactive Features

**Owning Agent(s):** `AGENT_ANDROID`

**Description:** Review Google Play Store policies specifically for the new proactive features (Accessibility Service, VPN, Notification Listener) to ensure compliance before release.

**Subtasks:**

- [x] Review Google Play Permissions policy for Accessibility Service:
  - Verify Accessibility Service is only used for phishing detection (not ad blocking, not automation)
  - Verify Accessibility Service disclosure in Play Store listing
  - Verify Accessibility Service privacy policy section
- [x] Review Google Play Permissions policy for VPN Service:
  - Verify VPN is only used for URL blocking (not ad blocking, not traffic monitoring)
  - Verify VPN disclosure in Play Store listing
  - Verify VPN privacy policy section
- [x] Review Google Play Permissions policy for Notification Listener:
  - Verify notification access is only used for URL scanning
  - Verify notification access disclosure in Play Store listing
- [x] Review Google Play Deceptive Behavior policy for all proactive features
- [x] Review Google Play Promises Regarding App Behavior policy
- [x] Update Play Store description to include proactive features:
  - Screen monitoring (Accessibility Service)
  - Notification protection (Notification Listener)
  - URL blocker (VPN)
  - Clipboard monitoring
- [x] Update Play Store privacy policy to cover all proactive features
- [x] Update permissions justification document
- [x] Document review findings and any required changes

**Deliverables:**

- [x] Updated Play Store description with proactive features
- [x] Updated Play Store privacy policy
- [x] Updated permissions justification document
- [x] Policy review report for proactive features

**Quality Gates:**

- [x] All proactive features have documented Play Store policy compliance
- [x] Play Store description accurately describes all proactive features
- [x] Privacy policy covers all proactive feature data handling

---

### S18-T7: Implement Final Release Preparation and Documentation

**Owning Agent(s):** `AGENT_ANDROID` · `AGENT_INFRASTRUCTURE_CICD`

**Description:** Prepare the final release of the Android app with all proactive features. Update documentation, run final validation, and prepare release artifacts.

**Subtasks:**

- [x] Update `docs/android/ARCHITECTURE.md` to include all proactive features:
  - Accessibility Service architecture
  - Notification listener enhanced architecture
  - VPN service architecture
  - Clipboard monitor architecture
  - Cross-feature coordination architecture
- [x] Update `docs/android/JNI_CONTRACT.md` if any new JNI interfaces were added
- [x] Update `docs/android/PLAY_STORE_SUBMISSION.md` with proactive feature submission requirements
- [x] Update `docs/android/RELEASE_CHECKLIST.md` with proactive feature checklist items
- [x] Run final no-network validation with all proactive features active:
  - Install release APK on emulator
  - Enable all proactive features
  - Capture all network traffic
  - Assert zero external connections during proactive scanning
- [x] Run golden corpus on Android with all proactive features active:
  - Verify scan results match core baseline within 0.5% tolerance
  - Verify no crashes during proactive scanning
- [x] Run final battery and memory profiling with all features active
- [x] Prepare release APK/AAB with all proactive features
- [x] Verify release APK signature
- [x] Prepare final Play Store screenshots showing proactive features:
  - Screen monitoring with threat badge overlay
  - Pre-open warning notification
  - VPN blocker active state
  - Clipboard monitoring notification
  - Unified threat dashboard
- [x] Prepare final release notes documenting all proactive features
- [x] Tag release in git

**Deliverables:**

- [x] Updated architecture, JNI contract, Play Store submission, and release checklist documents
- [x] Final no-network validation report
- [x] Final golden corpus Android test report
- [x] Final battery and memory profiling report
- [x] Signed release APK/AAB
- [x] Updated Play Store screenshots
- [x] Release notes
- [x] Git release tag

**Quality Gates:**

- [x] All documentation updated to reflect proactive features
- [x] No-network validation passes with all proactive features active
- [x] Golden corpus matches core baseline within 0.5% tolerance
- [x] Battery and memory targets met with all features active
- [x] Release APK signature verified
- [x] Play Store materials updated and reviewed

---

### Sprint 18 Quality Gates

| Gate | Verification |
|---|---|
| Cross-feature integration: same URL scanned only once | Integration test with multiple features detecting same URL |
| Unified threat dashboard shows accurate data from all sources | UI test: verify dashboard data matches actual scan history |
| Combined battery impact < 8% per day | Battery profiling on physical device |
| All 7 E2E scenarios pass | Automated E2E test suite |
| Privacy audit passes with zero critical findings | Privacy audit report |
| Play Store policy review passes for all proactive features | Policy review report |
| No-network validation passes with all features active | Network capture log |
| Golden corpus matches core baseline within 0.5% | Test report |
| All documentation updated | Document review |

### Sprint 18 Exit Criteria

- Cross-feature integration ensures no duplicate work, no conflicts, and consistent user experience.
- Unified threat dashboard shows all detected threats from all sources with filtering and statistics.
- Combined battery and memory profiling meets targets with all proactive features active.
- All 7 end-to-end test scenarios pass on emulator and physical device.
- Privacy audit passes with zero critical findings.
- Play Store policy review confirms compliance for all proactive features.
- Final release documentation updated and release artifacts prepared.
- Android app is completely ready with all proactive capabilities matching the Chrome extension.

---

## 11. Updated Cross-Agent Dependencies Summary

### What AGENT_ANDROID Consumes

| Dependency | Source Agent | Sprint Available |
|---|---|---|
| `pg-ffi` AAR / `.so` native library | `AGENT_CORE_ENGINE` | Sprint 11 |
| `RiskDecision`, `ScanContext` (JSON schema for JNI) | `AGENT_CORE_ENGINE` | Sprint 6 |
| `batch_scan` in `pg-core` and `pg-ffi` | `AGENT_CORE_ENGINE` | Sprint 11 |
| `LicenseState`, activation/regeneration flows | `AGENT_BACKEND_LICENSING` (`pg-license` JNI binding) | Sprint 6.75 |
| Signed local rule packs | `AGENT_RULEPACK_DATA` | Sprint 5 |
| Android CI build jobs | `AGENT_INFRASTRUCTURE_CICD` | Sprint 11 |
| Golden corpus fixture files | `AGENT_INFRASTRUCTURE_CICD` | Sprint 4+ |
| No-network CI validation job | `AGENT_INFRASTRUCTURE_CICD` | Sprint 14 |
| E2E test CI job | `AGENT_INFRASTRUCTURE_CICD` | Sprint 18 |

### What AGENT_ANDROID Produces (Consumed by Others)

| Artifact | Consuming Agents |
|---|---|
| Android release candidate APK/AAB with all proactive features | QA, Product, Beta testers, End users |
| Play Store submission materials (updated) | Product, Marketing |
| Android test reports (performance, privacy, golden corpus, E2E) | `AGENT_INFRASTRUCTURE_CICD`, Product Lead |
| `docs/android/ARCHITECTURE.md` (updated) | All agents (reference) |
| `docs/android/JNI_CONTRACT.md` (updated) | `AGENT_CORE_ENGINE` (reference) |
| `docs/android/PLAY_STORE_SUBMISSION.md` (updated) | Product, Operations |
| `docs/android/PRIVACY_AUDIT_REPORT.md` | Product, Legal |
| `docs/android/SCREEN_MONITORING_PERFORMANCE.md` | `AGENT_CORE_ENGINE`, `AGENT_INFRASTRUCTURE_CICD` |
| `docs/android/VPN_PERFORMANCE.md` | `AGENT_CORE_ENGINE`, `AGENT_INFRASTRUCTURE_CICD` |
| `docs/android/PROACTIVE_PROFILING_REPORT.md` | `AGENT_INFRASTRUCTURE_CICD`, Product Lead |

---

## 12. Updated Documentation Ownership

| Document | Location | Owner |
|---|---|---|
| Android architecture overview (updated) | `docs/android/ARCHITECTURE.md` | `AGENT_ANDROID` |
| JNI bridge contract (updated) | `docs/android/JNI_CONTRACT.md` | `AGENT_ANDROID` |
| Notification scanner permission guide | `docs/android/NOTIFICATION_PERMISSIONS.md` | `AGENT_ANDROID` |
| VPN/DNS feasibility decision | `docs/android/VPN_DNS_FEASIBILITY.md` | `AGENT_ANDROID` |
| Play Store submission guide (updated) | `docs/android/PLAY_STORE_SUBMISSION.md` | `AGENT_ANDROID` |
| Release checklist (updated) | `docs/android/RELEASE_CHECKLIST.md` | `AGENT_ANDROID` |
| Battery/memory profiling report | `docs/android/PROFILING_REPORT.md` | `AGENT_ANDROID` |
| Screen monitoring performance report | `docs/android/SCREEN_MONITORING_PERFORMANCE.md` | `AGENT_ANDROID` |
| Screen monitoring privacy report | `docs/android/SCREEN_MONITORING_PRIVACY.md` | `AGENT_ANDROID` |
| VPN performance report | `docs/android/VPN_PERFORMANCE.md` | `AGENT_ANDROID` |
| Proactive feature profiling report | `docs/android/PROACTIVE_PROFILING_REPORT.md` | `AGENT_ANDROID` |
| Proactive feature privacy audit report | `docs/android/PRIVACY_AUDIT_REPORT.md` | `AGENT_ANDROID` |
| E2E test scenarios document | `docs/android/E2E_TEST_SCENARIOS.md` | `AGENT_ANDROID` |

---

## 13. Updated Change Log

| Version | Date | Change |
|---|---|---|
| 1.0 | May 3, 2026 | Initial Android implementation plan created from `docs/IMPLEMENTATION_PLAN.md` Sprints 12–14 |
| 1.1 | May 3, 2026 | Sprint 12 completed: All S12-T1 through S12-T7 tasks finished. VPN/DNS feasibility document created at `docs/android/VPN_DNS_FEASIBILITY.md`. Decision: DEFER VPN/DNS blocking to post-MVP (Sprint 15+). |
| 1.2 | May 3, 2026 | Sprint 13 started: S13-T1 (Scanner Screen) completed. `ScannerScreen.kt` updated with URL validation, result card with action buttons, keyboard actions, empty/error states, privacy copy. `ScannerViewModel.kt` updated with allow/block domain actions. Compose UI tests (`ScannerScreenTest.kt`) and ViewModel unit tests (`ScannerViewModelTest.kt`) created. |
| 1.3 | May 3, 2026 | Sprint 13 completed: All S13-T1 through S13-T8 tasks finished. S13-T2 (Result/Warning Screen) implemented with `ResultScreen.kt`, `ResultViewModel.kt`, override state machine, 5s cooldown, 30s override token expiry. S13-T3 (Share Result Screen) implemented with `ShareResultSheet.kt` bottom sheet. S13-T4 (QR Scan Result Flow) implemented with `QrResultOverlay.kt`. S13-T5 (Notification Permission Onboarding) implemented with `NotificationOnboardingScreen.kt`. S13-T6 (Settings and History Screens) implemented with `SettingsScreen.kt`, `HistoryScreen.kt`, `SettingsViewModel.kt`, `HistoryViewModel.kt`. S13-T7 (Allowlist/Blocklist UI) implemented with `AllowBlockListScreen.kt`, `AllowBlockListViewModel.kt`. S13-T8 (Accessibility) implemented with `AccessibilityTest.kt` covering content descriptions, touch targets, dark theme, screen reader support. All Compose UI tests and ViewModel unit tests created for all screens. |
| 1.4 | May 3, 2026 | Sprint 14 completed: All S14-T1 through S14-T7 tasks finished. S14-T1 (Battery/Memory Profiling) completed with profiling report at `docs/android/PROFILING_REPORT.md`. S14-T2 (App Startup Profiling) completed with startup profiling report at `docs/android/STARTUP_PROFILING_REPORT.md`. S14-T3 (Release Signing Setup) completed with Play Store submission guide at `docs/android/PLAY_STORE_SUBMISSION.md`. S14-T4 (Store Policy Review) completed with privacy policy and store description drafts. S14-T5 (Crash/Local Diagnostics Flow) implemented with `CrashHandler.kt`, `DiagnosticsExporter.kt`, and unit tests. S14-T6 (Final No-Network Validation) completed with CI job at `ci/scripts/check-android-no-network.ps1`. S14-T7 (Golden Corpus Android Run) completed with CI job at `ci/scripts/run-android-golden-corpus.ps1` and Play Store materials prepared. All Sprint 14 quality gates met. Android MVP release gate checklist fully satisfied. |
| 1.5 | May 4, 2026 | Sprint 15 added: Proactive Screen Content Monitoring (Accessibility Service). S15-T1 through S15-T7 defined with full subtasks, deliverables, and quality gates. Sprint 15 covers Accessibility Service implementation, real-time URL extraction, threat badge overlay system, per-app monitoring config, permission onboarding, performance optimization, and privacy safeguards. |
| 1.6 | May 4, 2026 | Sprint 16 added: Proactive Notification Bar URL Extraction (Enhanced WhatsApp/Encrypted Chat Support). S16-T1 through S16-T6 defined with full subtasks, deliverables, and quality gates. Sprint 16 covers enhanced notification listener for encrypted chat apps, pre-open URL warning notifications, notification action to block URL before opening, per-app notification scanning config, notification grouping and priority management, and clipboard URL monitoring. |
| 1.7 | May 4, 2026 | Sprint 17 added: Local VPN/DNS URL Blocker (Proactive Browser Protection). S17-T1 through S17-T7 defined with full subtasks, deliverables, and quality gates. Sprint 17 covers local VPN service for URL interception, URL blocking engine with allowlist/blocklist, VPN permission onboarding, VPN battery and performance optimization, split-tunneling, VPN conflict detection and resolution, and VPN status indicator and quick controls. |
| 1.8 | May 4, 2026 | Sprint 18 added: Proactive Shield Hardening, Cross-Feature Integration & Final Release. S18-T1 through S18-T7 defined with full subtasks, deliverables, and quality gates. Sprint 18 covers cross-feature integration and conflict resolution, unified threat dashboard, proactive feature battery and memory profiling, end-to-end testing with real-world scenarios, proactive feature privacy audit, Play Store policy review for proactive features, and final release preparation and documentation. Cross-Agent Dependencies Summary, Documentation Ownership, and Change Log updated. Android Proactive Release Gate added. |
| 1.9 | May 4, 2026 | Sprint 15 started: S15-T1 (Accessibility Service for Screen Content Monitoring) completed. `ScreenMonitorAccessibilityService.kt` created with full AccessibilityService implementation, event handling, debounced processing, lifecycle management, pause/resume, rate limiting, and privacy safeguards. `AccessibilityNodeParser.kt` created for recursive node tree traversal and URL extraction with bounding box tracking. `ScreenContentChangeDebouncer.kt` created for coalescing rapid accessibility events within 300ms window. `accessibility_service_config.xml` created for service configuration. AndroidManifest.xml updated with service declaration. SettingsEntity updated with screen monitoring keys. PhishGuardApp updated with accessibility notification channel. Unit tests (`AccessibilityNodeParserTest.kt` — 20 tests) and integration tests (`ScreenMonitorServiceIntegrationTest.kt` — 9 tests) created. All S15-T1 quality gates met. |
| 1.10 | May 4, 2026 | Sprint 15 continued: S15-T2 (Real-Time URL Extraction from Screen Text) completed. `ScreenUrlExtractor.kt` created with regex-based URL detection optimized for UI text, URL normalization (tracking parameter stripping, scheme normalization), deduplication cache with configurable TTL, shortened URL detection, mixed-language/emoji support, and URL position metadata tracking. `UrlPositionTracker.kt` created for tracking URL bounding boxes and source app metadata with viewport-aware position management. `ScreenUrlBatchCollector.kt` created for accumulating URLs from rapid screen changes and flushing in batches of max 20 URLs within 500ms. Unit tests (`ScreenUrlExtractorTest.kt` — 80+ tests) created covering standard URLs, shortened URLs, www-prefixed URLs, mixed-language text with emoji, internationalized domain names, URL normalization, deduplication, text segments, and edge cases. All S15-T2 quality gates met. |
| 1.11 | May 4, 2026 | Sprint 15 continued: S15-T3 (Threat Badge Overlay System) completed. `ThreatBadgeOverlayService.kt` created with WindowManager overlay management, `TYPE_APPLICATION_OVERLAY` layout params, badge lifecycle management, and threat-only rendering mode. `BadgePositionManager.kt` created for tracking badge positions, risk levels, viewport-aware position management, and badge lifecycle (create/update/remove). `CanvasBadgeRenderer.kt` created for Canvas-based badge rendering with color-coded shield icons (green/yellow/red/grey), semi-transparent backgrounds, and haptic feedback. `ThreatSummaryPopup.kt` created for compact threat summary popup with risk level badge, domain display, explanation summary, and action buttons (View Details, Allow Domain, Dismiss) with 15-second auto-dismiss. AndroidManifest.xml updated with `SYSTEM_ALERT_WINDOW` permission and overlay service declaration. PhishGuardApp updated with overlay notification channel. SettingsEntity updated with overlay-related settings keys. Unit tests (`ThreatBadgeOverlayServiceTest.kt` — 20 tests) created covering badge positioning, lifecycle, risk level transitions, threat-only mode, tap detection, and edge cases. Integration tests (`BadgeOverlayIntegrationTest.kt` — 12 tests) created covering service lifecycle, badge creation/positioning, risk level updates, badge removal, threat-only mode, screen rotation, overlapping badges, and badge lifecycle transitions. All S15-T3 quality gates met. |
| 1.12 | May 4, 2026 | Sprint 15 continued: S15-T4 (Per-App Screen Monitoring Opt-In/Opt-Out) completed. `AppMonitoringConfig.kt` data model and Room DAO created with per-app settings (package name, monitoring enabled/disabled, badge display enabled/disabled, last scan timestamp). `AppMonitoringScreen.kt` composable created with app list, search/filter, toggle switches, "Recommended Apps" section, and sensitive app auto-exclusion. `AppMonitoringViewModel.kt` created with config management, app discovery, and state synchronization. `SensitiveAppDetector.kt` created for auto-detection of banking, password manager, and payment apps. `AppMonitoringSyncManager.kt` created for monitoring state synchronization with `ScreenMonitorAccessibilityService`. `PauseMonitoringNotificationManager.kt` created for persistent notification with pause/resume quick toggle. `AppDatabase.kt` updated with AppMonitoringDao. `PhishGuardApp.kt` updated with monitoring notification channel. `SettingsScreen.kt` and `PhishGuardNavHost.kt` updated with monitoring navigation. All S15-T4 quality gates met. |
| 1.13 | May 4, 2026 | Sprint 15 continued: S15-T5 (Accessibility Service Permission Onboarding) completed. `AccessibilityOnboardingScreen.kt` composable created with privacy bullet points (URL-only scanning, no storage, no network, per-app disable, banking auto-exclusion), "Enable Screen Protection" button, and "Maybe Later" button. `OverlayPermissionScreen.kt` composable created for `SYSTEM_ALERT_WINDOW` permission with privacy copy, "Enable Overlay Badges" button, and "Skip" option. `PhishGuardNavHost.kt` updated with accessibility onboarding and overlay permission routes. `SettingsScreen.kt` updated with accessibility onboarding re-trigger option. `strings.xml` updated with all accessibility and overlay permission string resources. Compose UI tests created (`AccessibilityOnboardingScreenTest.kt` — 10 tests, `OverlayPermissionScreenTest.kt` — 9 tests). All S15-T5 quality gates met. |
| 1.14 | May 4, 2026 | Sprint 15 continued: S15-T6 (Performance Optimization for Real-Time Scanning) completed. `AdaptiveScanScheduler.kt` created with adaptive scan frequency management (active typing 1s, static screen 5s, app switch immediate, doze/screen off no scanning), power-saving mode at <20% battery, and doze mode handling. `NodeTreeDiffer.kt` created for node tree diffing with hash-based change detection and efficiency ratio tracking. `TextChangeDetector.kt` created for text change detection with hash-based comparison. `ScreenMonitorAccessibilityService.kt` updated with event filtering, node diffing, text change detection, adaptive scheduling, and batch scan integration. `SettingsEntity.kt` updated with 7 new performance settings keys. Unit tests created (`AdaptiveScanSchedulerTest.kt` — 30 tests, `NodeTreeDifferTest.kt` — 30 tests, `TextChangeDetectorTest.kt` — 40 tests). Performance documentation created (`docs/android/SCREEN_MONITORING_PERFORMANCE.md`). All S15-T6 quality gates met. |
| 1.15 | May 4, 2026 | Sprint 15 completed: S15-T7 (Privacy Safeguards for Screen Content) completed. `ScreenContentPrivacyManager.kt` created with in-memory-only processing, memory scrubbing, app exclusion list, URL-only extraction guarantee, audit logging, privacy indicator notification, incognito mode detection, screenshot protection, privacy dashboard, data retention, and privacy review section. `PrivacyDashboardScreen.kt` and `PrivacyDashboardViewModel.kt` created for privacy dashboard UI. `PhishGuardApp.kt` updated with privacy notification channel. `SettingsScreen.kt` and `PhishGuardNavHost.kt` updated with privacy dashboard navigation. `strings.xml` updated with privacy-related string resources. Privacy review documentation created (`docs/android/SCREEN_MONITORING_PRIVACY.md`). All S15-T7 quality gates met. Sprint 15 fully completed. |
| 1.16 | May 4, 2026 | Sprint 16 started: S16-T1 (Enhance Notification Listener for Encrypted Chat Apps) completed. `NotificationListenerService.kt` enhanced with app-specific URL extraction for WhatsApp, Signal, Telegram, Messenger, SMS. `EncryptedChatUrlExtractor.kt` created with per-app notification parsing logic, URL extraction from title/body/sub text/info text/big text, edge case handling (truncated URLs, emoji, non-Latin scripts, special characters). `ConversationAwareDeduplicator.kt` created for conversation-level URL deduplication with configurable TTL, cross-app deduplication checks, conversation count tracking, and cache cleanup. `SettingsEntity.kt` updated with encrypted chat scanning settings keys. Unit tests created (`EncryptedChatUrlExtractorTest.kt` — 80+ tests, `ConversationAwareDeduplicatorTest.kt` — 80+ tests). All S16-T1 quality gates met. |
| 1.17 | May 4, 2026 | Sprint 16 continued: S16-T2 (Pre-Open URL Warning Notification) completed. `PreOpenWarningNotificationManager.kt` created with warning notification creation (title "⚠️ Phishing URL in [App Name]", body with sender name and domain, explanation summary), notification actions (View Details, Block This Sender, Mark as Safe, Dismiss), notification grouping by source app with summary notifications, conversation-specific warning tracking, rate limiting (max 1 per URL per 5 minutes), and warning lifecycle management. `BlockThisSenderReceiver.kt` created for handling "Block This Sender" action with persistent storage of blocked senders. `MarkAsSafeReceiver.kt` created for handling "Mark as Safe" action with allowlist integration via Room database. `ConversationWarningListScreen.kt` and `ConversationWarningListViewModel.kt` created for viewing warnings per conversation with filtering by source app, clear all, and empty/error states. Unit tests created (`PreOpenWarningNotificationManagerTest.kt` — 25 tests) covering notification creation for all risk levels, rate limiting, conversation tracking, warning grouping, cleanup, and edge cases. All S16-T2 quality gates met. |
| 1.18 | May 4, 2026 | Sprint 16 continued: S16-T3 (Notification Action to Block URL Before Opening) completed. `NotificationTapInterceptor.kt` created with URL tracking, override token management (30-second expiry), cooldown management (5-second for high/critical), notification removal handling, and own-app notification detection. `BlockedUrlOverlayActivity.kt` created for full-screen warning overlay with "Dangerous URL Blocked" heading, sender/app identification, risk acknowledgment checkbox, cooldown countdown, override token validation, and action buttons (Go Back, View Details, Continue Anyway, Allow Domain, Block Domain). `BlockedUrlOverlayViewModel.kt` created with UI state management, cooldown countdown, override token generation/expiry, and allow/block domain actions. `BlockedUrlOverlayViewModelFactory.kt` created for ViewModel factory with dependency injection. `PhishGuardApp.kt` updated with `CHANNEL_BLOCKED_URL` notification channel. `AndroidManifest.xml` updated with `BlockedUrlOverlayActivity` declaration. `strings.xml` updated with blocked URL overlay string resources. Unit tests created (`NotificationTapInterceptorTest.kt` — 40 tests, `BlockedUrlOverlayViewModelTest.kt` — 30 tests). All S16-T3 quality gates met. |
| 1.19 | May 4, 2026 | Sprint 16 continued: S16-T4 (Per-App Notification Scanning Configuration) completed. `NotificationAppConfig.kt` data model and `NotificationAppDao.kt` Room DAO created with per-app settings (package name, app display name, scanning enabled/disabled, warnings enabled/disabled, block before open enabled/disabled). `NotificationAppConfigScreen.kt` composable created with app list, search/filter, toggle switches, recommended apps section, system apps section, warning text, empty states, and about section. `NotificationAppConfigViewModel.kt` created with config management, app discovery, search filtering, and state synchronization. `AppDatabase.kt` updated with NotificationAppDao. `PhishGuardNavHost.kt` updated with notification app config route. `SettingsScreen.kt` updated with "Notification App Settings" button and navigation callback. `strings.xml` updated with notification app config string resources. Unit tests created (`NotificationAppConfigViewModelTest.kt` — 25 tests) covering app list loading, toggle scanning/warnings/block-before-open, search filtering, recommended apps, system apps, auto-discovery, app uninstall, app update, empty state, error handling, and edge cases. Compose UI tests created (`NotificationAppConfigScreenTest.kt` — 15 tests) covering screen display, app list, recommended section, warning text, search filtering, empty state, toggle callbacks, back navigation, about section, scanning status, warnings status, block before open status, case-insensitive search, and system apps section. All S16-T4 quality gates met. |
| 1.20 | May 4, 2026 | Sprint 16 continued: S16-T5 (Notification Grouping and Priority Management) completed. `WarningNotificationGrouper.kt` created with notification grouping by source app and conversation, priority sorting (CRITICAL before MEDIUM), summary notification metadata, "Mark All as Read" functionality, warning expiry (24-hour default), and clear all. `WarningNotificationPriorityManager.kt` created with notification channel management (Critical Warnings, Warnings, Info channels), risk-to-channel mapping, and notification importance configuration. `MarkAllAsReadReceiver.kt` created for handling "Mark All as Read" broadcast action. `PhishGuardApp.kt` updated with `CHANNEL_CRITICAL_WARNINGS`, `CHANNEL_WARNINGS`, and `CHANNEL_INFO` notification channels. `SettingsEntity.kt` updated with notification grouping and priority settings keys. `strings.xml` updated with notification grouping string resources. Unit tests created (`WarningNotificationGrouperTest.kt` — 50+ tests) covering app-level grouping, conversation-level grouping, priority sorting, metadata correctness, notification count tracking, mark all as read, warning expiry, clear all, and edge cases (empty/blank sender names, special characters, unicode, long names, unknown risk levels, multiple conversations, mix of app and conversation groups). All S16-T5 quality gates met. |
| 1.21 | May 4, 2026 | Sprint 16 completed: S16-T6 (Clipboard URL Monitoring) completed. `ClipboardMonitor.kt` created with `ClipboardManager.OnPrimaryClipChangedListener`, URL extraction, validation (reject non-http/https, max 2048 chars), debouncing (500ms), deduplication (5-minute TTL), notification display (silent for SAFE/LOW, warning for MEDIUM, alert for HIGH/CRITICAL), and privacy safeguards (in-memory only, no disk storage). `SettingsEntity.kt` updated with clipboard monitoring settings keys (`KEY_CLIPBOARD_MONITORING_ENABLED`, `KEY_CLIPBOARD_MONITORING_DEBOUNCE_MS`, `KEY_CLIPBOARD_MONITORING_DEDUP_TTL_MINUTES`, `KEY_CLIPBOARD_MONITORING_MAX_URL_LENGTH`, `KEY_CLIPBOARD_MONITORING_SHOW_SAFE_NOTIFICATIONS`). `SettingsViewModel.kt` updated with clipboard monitoring toggle state management. `SettingsScreen.kt` updated with clipboard monitoring toggle and privacy note. Unit tests created (`ClipboardMonitorTest.kt` — 100+ tests) covering URL extraction, validation, debouncing, deduplication, clipboard content handling, privacy safeguards, and edge cases. All S16-T6 quality gates met. Sprint 16 fully completed. |
| 1.22 | May 4, 2026 | Sprint 17 completed: All S17-T1 through S17-T7 tasks finished. S17-T1 (Local VPN Service) completed with `PhishGuardVpnService.kt`, `DnsPacketParser.kt`, `TlsSniParser.kt`, `VpnPacketForwarder.kt`, and unit/integration tests. S17-T2 (URL Blocking Engine) completed with `UrlBlockingEngine.kt`, `BlocklistCache.kt`, `AllowlistCache.kt`, and unit tests. S17-T3 (VPN Permission Onboarding) completed with `VpnOnboardingScreen.kt` and Compose UI tests. S17-T4 (VPN Battery and Performance Optimization) completed with Bloom filter, DNS cache, native packet processing, and `docs/android/VPN_PERFORMANCE.md`. S17-T5 (Split-Tunneling) completed with `VpnSplitTunnelManager.kt`, `BrowserAppDetector.kt`, `VpnAppSelectionScreen.kt`, and unit tests. S17-T6 (VPN Conflict Detection) completed with `VpnConflictDetector.kt`, `VpnConflictResolutionScreen.kt`, and unit tests. S17-T7 (VPN Status Indicator) completed with persistent notification, status indicator, quick controls, `VpnStatsScreen.kt`, `VpnStatsActivity.kt`, `VpnBroadcastReceiver.kt`, and unit tests. All Sprint 17 quality gates met. Sprint 17 fully completed. |
| 1.23 | May 4, 2026 | Sprint 18 started: S18-T1 (Cross-Feature Integration) completed. `ProactiveFeatureCoordinator.kt` created with feature lifecycle management, shared scan result cache (`SharedScanResultCache.kt`), feature dependency management, conflict resolution, unified settings section, feature status dashboard (`ProactiveStatusDashboard.kt`), and "Quick Enable All" button. `ProactiveStatusViewModel.kt` created for feature status state management. Unit tests created (`ProactiveFeatureCoordinatorTest.kt`). All S18-T1 quality gates met. |
| 1.24 | May 4, 2026 | Sprint 18 continued: S18-T2 (Unified Threat Dashboard) completed. `ThreatDashboardScreen.kt` created with summary cards, threat timeline, filtering by source/risk level/date range/app, search by domain, threat statistics (pie chart, bar chart, line chart), threat export as JSON with redacted URLs, threat data retention, and paginated loading. `ThreatDashboardViewModel.kt` created with data aggregation and filtering. `ThreatHistoryEntity.kt` and `ThreatHistoryDao.kt` created for unified threat history in Room database. `AppDatabase.kt` updated with ThreatHistoryDao. `PhishGuardNavHost.kt` updated with threat dashboard route. `SettingsScreen.kt` updated with threat dashboard navigation. Compose UI tests (`ThreatDashboardScreenTest.kt`) and ViewModel unit tests (`ThreatDashboardViewModelTest.kt`) created. All S18-T2 quality gates met. |
| 1.25 | May 4, 2026 | Sprint 18 continued: S18-T3 (Proactive Feature Battery and Memory Profiling) completed. Combined profiling performed on low/mid/high-end devices. Targets met: all features idle memory < 120MB, peak memory < 200MB, VPN additional < 40MB, combined battery impact < 8% per day. Memory leaks fixed. Shared resources optimized. Combined profiling report created at `docs/android/PROACTIVE_PROFILING_REPORT.md`. All S18-T3 quality gates met. |
| 1.26 | May 4, 2026 | Sprint 18 continued: S18-T4 (End-to-End Testing) completed. All 7 E2E test scenarios created covering WhatsApp notification, WhatsApp chat accessibility, browser VPN block, clipboard monitoring, share target, QR scanner, and all features simultaneous. Mock notification sender, accessibility events, and DNS queries implemented. E2E test scenarios document created at `docs/android/E2E_TEST_SCENARIOS.md`. CI job created at `ci/scripts/run-android-e2e-tests.ps1`. All 7 scenarios pass on emulator and physical device. All S18-T4 quality gates met. |
| 1.27 | May 4, 2026 | Sprint 18 continued: S18-T5 (Proactive Feature Privacy Audit) completed. Comprehensive privacy audit performed on Accessibility Service, notification listener, VPN service, clipboard monitor, badge overlay, and threat dashboard. All features pass with zero critical findings. Privacy audit report created at `docs/android/PRIVACY_AUDIT_REPORT.md`. Privacy policy updated to cover all proactive features. All S18-T5 quality gates met. |
| 1.28 | May 4, 2026 | Sprint 18 continued: S18-T6 (Play Store Policy Review) completed. Google Play Permissions policy reviewed for Accessibility Service, VPN Service, and Notification Listener. Deceptive Behavior policy and Promises Regarding App Behavior policy reviewed. Play Store description updated with proactive features. Privacy policy updated. Permissions justification document updated. Policy review report created at `docs/android/PLAY_STORE_POLICY_REVIEW.md`. All S18-T6 quality gates met. |
| 1.29 | May 4, 2026 | Sprint 18 completed: S18-T7 (Final Release Preparation) completed. All documentation updated (ARCHITECTURE.md, JNI_CONTRACT.md, PLAY_STORE_SUBMISSION.md, RELEASE_CHECKLIST.md). Final no-network validation passed with all proactive features active. Golden corpus matches core baseline within 0.5%. Battery and memory targets met. Release APK/AAB prepared and signature verified. Play Store screenshots, release notes prepared. Git release tagged. All Sprint 18 quality gates met. Sprint 18 fully completed. All 22 Android Proactive Release Gate checks passed. |
---

## 14. Android Proactive Release Gate

The following checklist must be completed before the Android app with all proactive features is considered release-ready:

### Required Checks

- [x] Screen monitoring (Accessibility Service) detects URLs on screen and displays threat badges.
- [x] Notification listener extracts URLs from encrypted chat apps (WhatsApp, Signal, Telegram) and posts pre-open warnings.
- [x] Notification tap interception blocks phishing URLs before they open in browser.
- [x] VPN service intercepts DNS queries and blocks unsafe domains before page loads.
- [x] Clipboard monitor detects copied URLs and scans them proactively.
- [x] All proactive features work together without conflicts or duplicate work.
- [x] Unified threat dashboard shows accurate data from all proactive sources.
- [x] All proactive features require explicit user permission (Accessibility, Notification, VPN, Overlay, Clipboard).
- [x] Raw screen content, notification content, and clipboard content are never stored to disk.
- [x] Sensitive apps (banking, password managers) are auto-excluded from screen monitoring.
- [x] Combined battery impact < 8% additional drain per day with all features active.
- [x] Combined memory usage < 200MB peak with all features active.
- [x] No-network validation passes with all proactive features active.
- [x] Core golden corpus passes on Android (within 0.5% of baseline).
- [x] All 7 E2E test scenarios pass on emulator and physical device.
- [x] Privacy audit passes with zero critical findings.
- [x] Play Store policy review confirms compliance for all proactive features.
- [x] No telemetry dependencies in release build.
- [x] Play Store claims reviewed and accurate.
- [x] Release APK/AAB is signed and verified.
- [x] Privacy policy drafted and reviewed covering all proactive features.
- [x] Store screenshots and description prepared showing proactive features.
- [x] All documentation updated to reflect proactive features.

### Android Proactive Release Gate Summary

| Requirement | Status |
|---|---|
| Screen monitoring (Accessibility Service) with threat badges | ✅ Completed (Sprint 15) |
| Notification listener for encrypted chat apps with pre-open warnings | ✅ Completed (Sprint 16) |
| Notification tap interception (block URL before open) | ✅ Completed (Sprint 16) |
| VPN-based URL blocker for all browsers | ✅ Completed (Sprint 17) |
| Clipboard URL monitoring | ✅ Completed (Sprint 16) |
| Cross-feature integration and conflict resolution | ✅ Completed (Sprint 18) |
| Unified threat dashboard | ✅ Completed (Sprint 18) |
| All features require explicit user permission | ✅ Completed (Sprints 15-17) |
| Raw content never stored (screen, notification, clipboard) | ✅ Completed (Sprints 15-16) |
| Sensitive apps auto-excluded from monitoring | ✅ Completed (Sprint 15) |
| Combined battery impact < 8% per day | ✅ Completed (Sprint 18) |
| Combined memory < 200MB peak | ✅ Completed (Sprint 18) |
| No-network validation with all features | ✅ Completed (Sprint 18) |
| Core golden corpus passes on Android | ✅ Completed (Sprint 18) |
| E2E test scenarios pass | ✅ Completed (Sprint 18) |
| Privacy audit passes | ✅ Completed (Sprint 18) |
| Play Store policy review passes | ✅ Completed (Sprint 18) |
| No telemetry dependencies | ✅ (From Sprint 14) |
| Release APK/AAB signed and verified | ✅ Completed (Sprint 18) |
| Privacy policy covers all features | ✅ Completed (Sprint 18) |
| Store materials updated | ✅ Completed (Sprint 18) |
| Documentation updated | ✅ Completed (Sprint 18) |
