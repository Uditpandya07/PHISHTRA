# Phishtra Android Security Client

The **Phishtra Android Security Client** provides sub-millisecond, zero-trust offline phishing detection across mobile applications, mobile web browsers, incoming push notifications, and network packets. Powered by a native Rust engine (`pg-core` via JNI FFI), the Android client runs 100% locally on-device without telemetry, external API lookups, or analytics.

---

## 🎯 Architecture Highlights

```
+-----------------------------------------------------------------------------------+
|                                 Android Client UI                                 |
|             (Jetpack Compose, Room DB, Navigation, Onboarding, License)           |
+--------------------------------─────────┬-----------------------------------------+
                                          │
    +-------------------------------------+-------------------------------------+
    │                                     │                                     │
    v                                     v                                     v
+-----------------------+     +-----------------------+     +-----------------------+
|  Accessibility Service|     |  Phishtra VPN Service |     | Notification Listener |
|  (Screen Monitoring)  |     | (DNS / TLS SNI Inter) |     |  (Push Interception)  |
+-----------┬-----------+     +-----------┬-----------+     +-----------┬-----------+
            │                             │                             │
            +-----------------------------┼-----------------------------+
                                          │
                                          v
                              +-----------------------+
                              |   Overlay Dispatcher  |
                              | (WorkManager/Deferred)|
                              +-----------┬-----------+
                                          │
                                          v
                              +-----------------------+
                              |    Rust JNI Bridge    |
                              |      (libpg_ffi.so)   |
                              +-----------------------+
```

---

## 🛡️ Core Functional Modules

### 1. Local On-Device VPN Service (`PhishtraVpnService.kt`)
- Intercepts outbound port 53 DNS queries and TLS ClientHello handshakes.
- Parses TLS Server Name Indication (SNI) frames in memory to identify domain destinations prior to HTTP GET payloads.
- Blocks blacklisted or homograph phishing domains at the socket level before content is rendered.

### 2. Spatial Accessibility Monitor (`ScreenMonitorAccessibilityService.kt`)
- Employs `NodeTreeDiffer` for delta-based spatial DOM tracking on active mobile browsers and social apps.
- Filters non-visible or static UI nodes to preserve battery life and minimize CPU utilization.

### 3. Asynchronous Overlay Dispatcher (`OverlayDispatchWorker.kt`)
- Offloads heavy JNI string conversions and neural rule evaluation to background worker threads.
- Triggers `ThreatBadgeOverlayService.kt` (`SYSTEM_ALERT_WINDOW`) to display color-coded threat badges directly over dangerous links.

---

## ⚙️ Building & Native Cross-Compilation

### Prerequisites
- Android Studio Hedgehog (2023.1.1+) or JDK 17+
- Android SDK 35+ / NDK 26+
- Rust target support: `aarch64-linux-android`, `armv7-linux-androideabi`, `x86_64-linux-android`

### Build Native Rust Libraries
```bash
./gradlew buildRustLibraries
```

### Build APK Packages
```bash
# Debug APK
./gradlew assembleDebug

# Production Release Bundle (Requires Signing Keystore)
# LICENSING_SERVICE_URL is the address of your licensing service. A debug build uses it too, if set.
export LICENSING_SERVICE_URL=https://licensing.example.com
./gradlew assembleRelease
```

---

## 🔒 Security & Privacy Guarantees

- **Zero Remote Scanning**: Scanning logic executes entirely inside `libpg_ffi.so`.
- **Memory Redaction**: User input URLs and clipboard entries are sanitized prior to database persistence.
- **Strict Android Permissions**: All sensitive privileges (`ACCESSIBILITY_SERVICE`, `BIND_VPN_SERVICE`, `SYSTEM_ALERT_WINDOW`) require explicit opt-in with detailed in-app justification modals.
