# PhishGuard Android — Architecture Overview

**Version:** 1.0  
**Date:** May 3, 2026  
**Sprint:** 14 (S14-T7)  
**Owner:** AGENT_ANDROID

---

## 1. Overview

PhishGuard Android is a Kotlin/Compose app that provides offline phishing URL detection. It uses a Rust native detection core via JNI, Room database for local storage, and Android platform services for proactive URL scanning.

### Key Design Principles

- **100% offline scanning** — No network calls during URL scanning (RULE-P1)
- **No telemetry** — No analytics, crash reporting, or data collection (RULE-P3)
- **Privacy-first** — Notification content never stored, URLs never uploaded (RULE-P5)
- **Local-first** — All data stored on-device only

---

## 2. Architecture Layers

```
┌─────────────────────────────────────────────────────────────┐
│                    UI Layer (Compose)                        │
│  ScannerScreen | ResultScreen | SettingsScreen | History    │
│  ShareResultSheet | QrResultOverlay | AllowBlockListScreen  │
│  NotificationOnboardingScreen | PermissionDialogs           │
└───────────────────────────┬─────────────────────────────────┘
                            │
┌───────────────────────────▼─────────────────────────────────┐
│                  ViewModel Layer                             │
│  ScannerViewModel | ResultViewModel | SettingsViewModel     │
│  HistoryViewModel | AllowBlockListViewModel                 │
└───────────────────────────┬─────────────────────────────────┘
                            │
┌───────────────────────────▼─────────────────────────────────┐
│                  Service Layer                               │
│  ScannerService | NotificationListenerService               │
│  WarningNotificationManager | NotificationUrlExtractor     │
│  CrashHandler | DiagnosticsExporter                         │
└───────────────────────────┬─────────────────────────────────┘
                            │
┌───────────────────────────▼─────────────────────────────────┐
│                  Data Layer (Room Database)                  │
│  ScanHistoryDao | SettingsDao | AllowBlockDao               │
│  AppDatabase | Entities                                     │
└───────────────────────────┬─────────────────────────────────┘
                            │
┌───────────────────────────▼─────────────────────────────────┐
│                  JNI Bridge (RustBridge.kt)                  │
│  Native → pg-ffi → pg-core (Rust detection engine)         │
└─────────────────────────────────────────────────────────────┘
```

---

## 3. Component Details

### 3.1 UI Layer

| Screen | File | Description |
|---|---|---|
| Scanner Screen | `ScannerScreen.kt` | Main screen with URL input, scan button, result card |
| Result Screen | `ResultScreen.kt` | Full-screen warning with override mechanics |
| Share Result Sheet | `ShareResultSheet.kt` | Bottom sheet for share-target results |
| QR Result Overlay | `QrResultOverlay.kt` | Camera preview overlay for QR results |
| Settings Screen | `SettingsScreen.kt` | Configuration toggles and controls |
| History Screen | `HistoryScreen.kt` | Paginated scan history with retention |
| Allow/Block List | `AllowBlockListScreen.kt` | Two-tab domain management |
| Notification Onboarding | `NotificationOnboardingScreen.kt` | Permission education screen |
| Permission Dialogs | `CameraPermissionDialog.kt`, `NotificationPermissionDialog.kt` | Rationale dialogs |

### 3.2 Service Layer

| Service | File | Description |
|---|---|---|
| Scanner Service | `ScannerService.kt` | Orchestrates URL scanning via JNI |
| Notification Listener | `NotificationListenerService.kt` | Monitors notifications for URLs |
| Warning Notification Manager | `WarningNotificationManager.kt` | Posts warning notifications |
| Notification URL Extractor | `NotificationUrlExtractor.kt` | Extracts URLs from notification text |
| Crash Handler | `CrashHandler.kt` | Local crash capture (no auto-reporting) |
| Diagnostics Exporter | `DiagnosticsExporter.kt` | User-initiated diagnostics export |

### 3.3 Data Layer

| DAO | Description |
|---|---|
| `ScanHistoryDao` | CRUD for scan history records |
| `SettingsDao` | Key-value settings persistence |
| `AllowBlockDao` | Allowlist/blocklist domain management |

### 3.4 JNI Bridge

| Class | Description |
|---|---|
| `RustBridge.kt` | JNI bindings to `pg-ffi` Rust library |
| Native methods: `initScanner()`, `scanUrl(url)`, `batchScan(urls)` | |

---

## 4. Data Flow

### 4.1 Manual URL Scan
```
User types URL → ScannerScreen → ScannerViewModel → ScannerService
    → RustBridge.scanUrl() → pg-ffi → pg-core → RiskDecision
    → Display result in ScannerScreen / ResultScreen
```

### 4.2 Share Target Scan
```
User shares URL from another app → ShareTargetActivity
    → URL extraction → ScannerService.scanUrl()
    → Display result in ShareResultSheet (bottom sheet)
```

### 4.3 QR Scan
```
Camera preview → ML Kit BarcodeScanning → URL extraction
    → ScannerService.scanUrl() → Display QrResultOverlay
    → Tap to open ResultScreen
```

### 4.4 Notification Scan
```
Notification posted → NotificationListenerService
    → NotificationUrlExtractor.extractUrls()
    → Deduplication check → ScannerService.scanUrl()
    → If high risk → WarningNotificationManager.postWarning()
```

---

## 5. Privacy Architecture

- **No INTERNET permission** for scanning — removed via `tools:node="remove"` in manifest
- **Network Security Config** — blocks all cleartext traffic, only allows TLS to licensing service
- **Notification content** — extracted URLs are immediately discarded after scan; raw text never stored
- **Crash reports** — stored locally (max 10), no auto-reporting; user must explicitly export
- **Diagnostics export** — user-initiated only; raw URLs redacted with `[REDACTED]`
- **Data extraction rules** — all databases excluded from cloud backup

---

## 6. Key Dependencies

| Dependency | Purpose |
|---|---|
| Jetpack Compose | UI framework |
| Room | Local database |
| CameraX | Camera preview for QR scanner |
| ML Kit Barcode Scanning | Offline QR code detection |
| Coil | Gallery image loading |
| WorkManager | Background scanning tasks |
| RustBridge (JNI) | Native detection engine |

---

## 7. Build Configuration

- **Min SDK:** 26 (Android 8.0)
- **Target SDK:** 35 (Android 15)
- **Build flavors:** debug, release
- **Release signing:** Environment variables via Gradle signing config
- **ProGuard/R8:** Enabled for release builds
- **NDK ABIs:** arm64-v8a, armeabi-v7a, x86_64, x86
