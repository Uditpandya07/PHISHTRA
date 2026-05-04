# PhishGuard Android App

## Overview

The PhishGuard Android app provides offline phishing URL scanning via a shared Rust core
through JNI. It includes a manual URL scanner, share-target integration, QR scanner,
notification-based URL scanning (with explicit user permission), and a full settings UI.

**Privacy-first design:** 100% offline scanning — no telemetry, analytics, crash-reporting,
ad-attribution, or external URL-scoring SDKs.

---

## Prerequisites

- Android Studio Hedgehog (2023.1.1) or later
- JDK 17+
- Android SDK 35+
- Android NDK 26+ (for Rust cross-compilation)
- Rust toolchain with `cargo-ndk` installed:
  ```bash
  cargo install cargo-ndk
  ```

---

## Building

### Debug build
```bash
./gradlew assembleDebug
```

### Release build
```bash
./gradlew assembleRelease
```

### Build Rust native libraries
```bash
./gradlew buildRustLibraries
```

---

## Release Signing

Release builds require the following environment variables to be set:

| Variable | Description |
|---|---|
| `PHISHGUARD_KEYSTORE_PATH` | Path to the keystore file |
| `PHISHGUARD_KEYSTORE_PASSWORD` | Keystore password |
| `PHISHGUARD_KEY_ALIAS` | Key alias (default: `phishguard-upload`) |
| `PHISHGUARD_KEY_PASSWORD` | Key password |

**⚠️ Important for local development:**
If these environment variables are not set, the release signing config will fall back to
`phishguard-upload-keystore.jks` (which does not exist in the repository) and empty passwords.
This means `assembleRelease` will **fail** on a dev machine without the proper env vars configured.
This is by design — release builds should only be performed in CI or by developers who have
the signing credentials.

For local testing of release-like builds, use the debug build type instead, which does not
require signing configuration.

---

## Project Structure

```
apps/android/
├── app/
│   ├── build.gradle.kts          # App module build config
│   ├── proguard-rules.pro        # R8/ProGuard rules
│   └── src/
│       ├── main/
│       │   ├── AndroidManifest.xml
│       │   ├── java/com/phishguard/
│       │   │   ├── MainActivity.kt
│       │   │   ├── PhishGuardApp.kt
│       │   │   ├── PhishGuardNavHost.kt
│       │   │   ├── data/          # Room database, DAOs, entities
│       │   │   ├── license/       # License management UI
│       │   │   ├── scanner/       # Scanner service, JNI bridge, crash handler
│       │   │   └── ui/            # Compose UI screens
│       │   ├── jniLibs/           # Pre-built Rust .so libraries
│       │   └── res/               # Resources (layouts, drawables, strings)
│       ├── test/                  # Unit tests
│       └── androidTest/           # Instrumentation tests
├── build.gradle.kts               # Root build config
├── settings.gradle.kts
└── gradle.properties
```

---

## Key Components

| Component | Description |
|---|---|
| `PhishGuardApp.kt` | Application class; initialises DB, scanner, CrashHandler, notification channels |
| `MainActivity.kt` | Compose entry point |
| `PhishGuardNavHost.kt` | Full nav graph: Scanner, Result, Settings, History, AllowBlockList, Onboarding, License |
| `RustBridge.kt` | JNI bridge with `initScanner`, `scanUrl`, `scanBatch`, `getVersion`, memory helpers |
| `ScannerService.kt` | Orchestration: validate → allow/block check → JNI scan → DB store → retention |
| `AppDatabase.kt` | Room database with three DAOs |
| `CrashHandler.kt` | Local crash capture (max 10 reports, URL redaction) |
| `DiagnosticsExporter.kt` | User-initiated diagnostics export (URLs redacted) |

---

## Testing

```bash
# Unit tests
./gradlew test

# Instrumentation tests
./gradlew connectedAndroidTest
```

---

## Documentation

See `docs/android/` for architecture overview, JNI contract, profiling reports,
Play Store submission guide, and release checklist.
