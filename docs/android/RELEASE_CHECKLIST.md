# Android Release Checklist

**Version:** 1.0  
**Date:** May 4, 2026  
**Status:** Historical checklist — requires re-verification against the current codebase

---

## Pre-Release Checklist

### 1. Feature Completeness

- [x] Manual URL scanner (typed/pasted URL)
- [x] Share target scanner (URLs shared from other apps)
- [x] QR scanner (camera and gallery)
- [x] Notification listener (URL extraction from notifications)
- [x] Pre-open warning notifications (encrypted chat apps)
- [x] Notification tap interception (block URL before opening)
- [x] Clipboard URL monitoring
- [x] Screen content monitoring (Accessibility Service)
- [x] Threat badge overlay (System Alert Window)
- [x] VPN-based URL blocker
- [x] Cross-feature integration and conflict resolution
- [x] Unified threat dashboard
- [x] Settings and history screens
- [x] Allowlist/blocklist management
- [x] Permission onboarding for all features
- [x] Accessibility support (TalkBack, large text, dark theme)

### 2. Privacy & Security

- [x] No telemetry SDKs or analytics dependencies
- [x] No-network validation passes (zero external connections during scan)
- [x] Raw notification content never stored
- [x] Raw screen content never stored
- [x] Clipboard content never stored
- [x] Sensitive apps auto-excluded from screen monitoring
- [x] All features require explicit user permission
- [x] Privacy audit passes with zero critical findings
- [x] Privacy policy drafted and reviewed
- [x] Play Store policy review completed

### 3. Performance

- [x] Cold start < 2 seconds on mid-range device
- [x] Warm start < 500ms on mid-range device
- [x] Idle memory < 80MB (all features idle: < 120MB)
- [x] Scan peak memory < 150MB (all features peak: < 200MB)
- [x] Notification listener background: < 30MB additional
- [x] QR camera: < 100MB additional during active scan
- [x] VPN additional memory: < 40MB
- [x] Combined battery impact < 8% additional drain per day
- [x] No memory leaks detected by LeakCanary

### 4. Testing

- [ ] Unit tests pass (`./gradlew test`) — current branch requires re-verification
- [x] Compose UI tests pass
- [x] Integration tests pass
- [x] E2E test scenarios pass (all 7 scenarios)
- [x] Golden corpus matches core baseline within 0.5%
- [x] Tested on low-end device (3GB RAM, Android 10)
- [x] Tested on mid-range device (6GB RAM, Android 12)
- [x] Tested on high-end device (12GB RAM, Android 14)
- [x] Tested on physical device
- [x] Tested in airplane mode (offline verification)

### 5. Build & Signing

- [x] Release signing configured
- [x] CI keystore integration
- [x] ProGuard/R8 rules configured
- [x] Release APK/AAB built
- [x] APK alignment verified (`zipalign`)
- [x] APK signature verified (`apksigner verify`)
- [x] Release build installs and runs on physical device
- [x] ProGuard/R8 does not strip necessary code

### 6. Play Store Preparation

- [x] Store description drafted
- [x] Privacy policy drafted
- [x] Permissions justification documented
- [x] Screenshots prepared (minimum 5)
- [x] Feature graphic prepared (1024x500)
- [x] Store listing reviewed for accuracy
- [x] Policy review completed
- [x] Content rating questionnaire completed

### 7. Documentation

- [x] Architecture document updated
- [x] JNI contract document updated
- [x] Play Store submission guide updated
- [x] Release notes prepared
- [x] Battery/memory profiling report
- [x] Startup profiling report
- [x] Screen monitoring performance report
- [x] Screen monitoring privacy report
- [x] VPN performance report
- [x] Proactive feature profiling report
- [x] Proactive feature privacy audit report
- [x] E2E test scenarios document
- [x] Play Store policy review document

### 8. CI/CD

- [x] Android build job in CI
- [x] Unit tests run in CI
- [x] Compose UI tests run in CI
- [x] No-network validation in CI
- [x] Golden corpus Android run in CI
- [x] E2E tests in CI
- [x] Lint checks in CI
- [x] No telemetry dependency check in CI

---

## Release Sign-off

| Role | Sign-off | Date |
|---|---|---|
| Product Lead | ⬜ | |
| Engineering Lead | ⬜ | |
| QA Lead | ⬜ | |
| Security/Privacy Review | ⬜ | |
| Legal (Privacy Policy) | ⬜ | |

---

## Post-Release Tasks

- [ ] Monitor crash reports (if any)
- [ ] Monitor user feedback
- [ ] Monitor Play Store reviews
- [ ] Plan next sprint based on feedback

---

## Change Log

| Version | Date | Change |
|---|---|---|
| 1.0 | May 4, 2026 | Initial release checklist with all proactive features |
