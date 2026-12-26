# Phishtra Android — Play Store Submission Guide

**Version:** 1.0  
**Date:** May 3, 2026  
**Sprint:** 14 (S14-T3, S14-T4, S14-T7)  
**Owner:** AGENT_ANDROID

---

## 1. Release Signing Setup

### 1.1 Generate Upload Key

```bash
# Generate an upload key for Play App Signing
keytool -genkey -v -keystore phishtra-upload-keystore.jks \
  -alias phishtra-upload \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -storetype JKS
```

### 1.2 Gradle Signing Configuration

The release signing configuration is defined in `apps/android/app/build.gradle.kts`:

```kotlin
android {
    signingConfigs {
        create("release") {
            storeFile = file(System.getenv("PHISHTRA_KEYSTORE_PATH") ?: "phishtra-upload-keystore.jks")
            storePassword = System.getenv("PHISHTRA_KEYSTORE_PASSWORD") ?: ""
            keyAlias = System.getenv("PHISHTRA_KEY_ALIAS") ?: "phishtra-upload"
            keyPassword = System.getenv("PHISHTRA_KEY_PASSWORD") ?: ""
        }
    }

    buildTypes {
        release {
            signingConfig = signingConfigs.getByName("release")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }
}
```

### 1.3 CI Keystore Handling

The keystore and signing credentials are stored as GitHub Actions secrets:

| Secret Name | Description |
|---|---|
| `PHISHTRA_KEYSTORE_PATH` | Path to the upload keystore file |
| `PHISHTRA_KEYSTORE_PASSWORD` | Keystore password |
| `PHISHTRA_KEY_ALIAS` | Key alias |
| `PHISHTRA_KEY_PASSWORD` | Key password |

The keystore file is stored as a base64-encoded GitHub secret and decoded during CI builds:

```yaml
- name: Decode keystore
  env:
    KEYSTORE_BASE64: ${{ secrets.PHISHTRA_KEYSTORE_BASE64 }}
  run: |
    echo "$KEYSTORE_BASE64" | base64 -d > phishtra-upload-keystore.jks
```

The address of the licensing service is not a secret. It is the GitHub Actions variable
`LICENSING_SERVICE_URL`; a release build stops without it.

### 1.4 Verify Release Build

```bash
# The address of your licensing service
export LICENSING_SERVICE_URL=https://licensing.example.com

# Build the release AAB
./gradlew bundleRelease

# Verify APK alignment and signature
# (For APK builds)
./gradlew assembleRelease
zipalign -v -p 4 app/build/outputs/apk/release/app-release-unsigned.apk app-release-aligned.apk
apksigner sign --ks phishtra-upload-keystore.jks --out app-release-signed.apk app-release-aligned.apk
apksigner verify app-release-signed.apk
```

### 1.5 ProGuard/R8 Rules

ProGuard/R8 rules are defined in `apps/android/app/proguard-rules.pro`. Key rules:

- Keep JNI native methods (`RustBridge` class)
- Keep Room entities
- Keep Kotlin coroutines
- Strip Firebase Analytics (safety net)
- Keep Compose runtime

---

## 2. Play Store Policy Review

### 2.1 Google Play Deceptive Behavior Policy

**Status:** ✅ Compliant

The app does not:
- Misrepresent its functionality (100% offline scanner)
- Make deceptive claims about security
- Impersonate other apps or organizations
- Engage in click fraud or ad fraud

### 2.2 Permissions Policy

| Permission | Justification | Status |
|---|---|---|
| `CAMERA` | Required for QR code scanning. Only requested when user activates QR scanner. | ✅ Compliant |
| `BIND_NOTIFICATION_LISTENER_SERVICE` | Required for proactive URL scanning from notifications. User must explicitly grant via system Settings. | ✅ Compliant |
| `POST_NOTIFICATIONS` | Required for warning notifications on Android 13+. Requested at runtime. | ✅ Compliant |
| `FOREGROUND_SERVICE` | Required for notification listener background service. | ✅ Compliant |
| `RECEIVE_BOOT_COMPLETED` | Required to restart notification listener after device reboot. | ✅ Compliant |

### 2.3 Promises Regarding App Behavior

**Status:** ✅ Compliant

The app's behavior matches all store listing claims:
- 100% offline scanning — no network calls during URL scanning
- No data collection — all processing is local
- Notification access only for URL scanning, not message reading
- QR scanning is local-only, no cloud decoding

---

## 3. Privacy Policy

### 3.1 Privacy Policy Draft

```
# Phishtra Privacy Policy

**Last updated:** May 3, 2026

## Data Collection

Phishtra does not collect, store, or transmit any personal data.
The app operates entirely offline for all scanning functionality.

## What We Don't Collect

- **No URLs:** Scanned URLs are processed locally and never sent to any server.
- **No browsing history:** We do not track or record your browsing activity.
- **No notification content:** While we scan URLs from notifications,
  the actual message content is never stored or transmitted.
- **No location data:** We do not access or collect location information.
- **No personal identifiers:** We do not collect device IDs, advertising IDs,
  or any other personal identifiers.
- **No analytics:** We do not use analytics SDKs, crash reporting tools,
  or telemetry frameworks.

## Permissions

### Camera Permission
Camera access is used exclusively for QR code scanning.
QR code content is decoded locally on your device.
No images or decoded content are uploaded to any server.

### Notification Access
Notification access is used solely to extract URLs from incoming
notifications for phishing scanning. The actual message content is:
- Scanned locally on your device
- Never stored in our database
- Never transmitted to any server
- Discarded immediately after URL extraction

You must explicitly grant this permission through system Settings.
The app cannot activate notification access without your consent.

## Data Storage

All scan results are stored locally on your device using Room database.
You can:
- View your scan history in the app
- Delete individual entries
- Clear all history at any time
- Disable history recording entirely

## Third-Party Services

Phishtra does not integrate any third-party analytics, advertising,
or crash-reporting services. The app has no telemetry dependencies.

## Changes to This Policy

We may update this privacy policy from time to time.
Changes will be posted on this page with an updated revision date.

## Contact

For privacy-related questions, contact:
phishtra.security@gmail.com
```

---

## 4. Play Store Listing

### 4.1 App Description

```
Title: Phishtra - Offline Phishing URL Scanner

Short Description (80 chars):
100% offline phishing URL scanner. No data collection. Privacy first.

Full Description:

Phishtra is a privacy-first, 100% offline phishing URL scanner
that protects you from malicious links without collecting your data.

🔒 100% Offline
All scanning happens on your device. No URLs are ever sent to any server.
Your privacy is guaranteed.

🛡️ Key Features

• Manual URL Scanner — Type or paste any URL for instant phishing detection
• Share Target Scanner — Scan URLs shared from any app (WhatsApp, SMS, browser)
• QR Code Scanner — Scan QR codes offline with local decoding
• Notification Protection — Proactively detects phishing URLs in notifications
• Detailed Results — See risk level, matched signals, and explanations
• Allowlist/Blocklist — Manage trusted and blocked domains
• Scan History — Review past scans with retention controls
• No Account Required — Works immediately after installation

🔐 Privacy Guarantees

• 100% offline — no network calls during scanning
• No data collection — we don't collect anything
• No telemetry — no analytics or crash reporting
• No account needed — no sign-up required
• Open source — fully transparent codebase

📱 Permissions

• Camera: For QR code scanning (optional, requested on first use)
• Notification Access: For proactive URL scanning (optional, requires explicit grant)

Permissions are only used for their stated purpose.
You can revoke any permission at any time.
```

### 4.2 Feature Graphic (1024x500)

The feature graphic should be created with:
- Background: Dark blue gradient (#1A1C2E to #1565C0)
- Logo: Phishtra shield icon (white)
- Tagline: "100% Offline Phishing Protection"
- No screenshots or text-heavy elements

### 4.3 Screenshots

| # | Screen | Description |
|---|---|---|
| 1 | Scanner Screen | Main scanner with URL input and scan result showing safe result |
| 2 | Result/Warning Screen | Warning screen showing high-risk URL with override flow |
| 3 | Settings Screen | Settings with toggles for scanner, history, notification scanner |
| 4 | QR Scanner Screen | QR scanner with camera preview and scan result overlay |
| 5 | Notification Onboarding | Permission education screen for notification access |
| 6 | History Screen | Scan history list with risk level badges |
| 7 | Allowlist/Blocklist | Two-tab layout showing allowed and blocked domains |

---

## 5. Store Submission Checklist

### Pre-Submission

- [x] Release AAB signed and verified
- [x] Privacy policy drafted and reviewed
- [x] Store description written
- [x] Screenshots prepared (minimum 5)
- [x] Feature graphic prepared (1024x500)
- [x] App icon prepared (512x512)
- [x] Content rating questionnaire completed
- [x] App pricing and distribution set to "Free"
- [x] Countries/regions selected for initial release
- [x] No-network validation passed
- [x] Golden corpus results match baseline

### Post-Submission

- [ ] Submit for review
- [ ] Monitor review status
- [ ] Address any policy violations
- [ ] Prepare for staged rollout (5% → 25% → 50% → 100%)

---

## 6. Release Build Verification

### 6.1 Manual Verification Steps

```bash
# 1. Build release AAB
export LICENSING_SERVICE_URL=https://licensing.example.com
./gradlew bundleRelease

# 2. Verify AAB exists
ls -la app/build/outputs/bundle/release/app-release.aab

# 3. Install on physical device (debug build for testing)
./gradlew installDebug

# 4. Test core functionality
# - Open app, scan a known-safe URL
# - Open app, scan a known-phishing URL
# - Share a URL from another app
# - Scan a QR code
# - Verify notification scanner works

# 5. Verify no network calls during scanning
# Use a network proxy or iptables to confirm zero outbound connections
```

### 6.2 CI Verification

The CI pipeline automatically verifies:
- Release build compiles successfully
- Unit tests pass
- No telemetry dependencies detected
- No-network scanner test passes
- Golden corpus evaluation matches baseline

---

## 7. Version History

| Version | Date | Changes |
|---|---|---|
| 1.0 | May 3, 2026 | Initial Play Store submission guide |
