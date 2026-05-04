# PhishGuard Android — Notification Scanner Permission Guide

**Version:** 1.0  
**Date:** May 3, 2026  
**Sprint:** 14 (S14-T7)  
**Owner:** AGENT_ANDROID

---

## 1. Overview

The notification scanner is a proactive protection feature that monitors incoming notifications for URLs and scans them for phishing threats. This document explains the permission requirements, user flow, and privacy guarantees.

---

## 2. Permission: `BIND_NOTIFICATION_LISTENER_SERVICE`

### 2.1 Why This Permission Is Needed

Android's `NotificationListenerService` requires the `BIND_NOTIFICATION_LISTENER_SERVICE` permission to access notification data. This permission:

- **Is NOT requested at install time** — must be explicitly granted by the user via system Settings
- **Is NOT a runtime permission** — cannot be requested via `requestPermissions()`
- **Requires manual user action** — user must navigate to Settings > Notification Access and enable PhishGuard

### 2.2 How to Request Permission

1. User activates notification scanner in PhishGuard settings
2. App shows the `NotificationOnboardingScreen` with privacy education
3. User taps "Enable Protection"
4. App opens system Settings > Notification Access via intent:
   ```kotlin
   val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
   startActivity(intent)
   ```
5. User finds "PhishGuard" in the list and enables it
6. User returns to PhishGuard — app detects permission grant

### 2.3 Permission Detection

```kotlin
fun isNotificationListenerEnabled(context: Context): Boolean {
    val packageName = context.packageName
    val flat = Settings.Secure.getString(
        context.contentResolver,
        "enabled_notification_listeners"
    )
    return flat?.contains(packageName) == true
}
```

---

## 3. User Flow

```
┌─────────────────┐     ┌──────────────────────┐     ┌─────────────────┐
│  User enables   │ ──► │  Onboarding screen   │ ──► │  System Settings │
│  notification   │     │  with privacy info   │     │  > Notification  │
│  scanner        │     │  "Enable Protection" │     │  Access          │
└─────────────────┘     └──────────────────────┘     └─────────────────┘
                                                              │
                                                              ▼
┌─────────────────┐     ┌──────────────────────┐     ┌─────────────────┐
│  Feature active │ ◄── │  Permission granted  │ ◄── │  User enables   │
│  Scanning URLs  │     │  detected by app     │     │  PhishGuard     │
└─────────────────┘     └──────────────────────┘     └─────────────────┘
```

---

## 4. Privacy Guarantees

The following guarantees are communicated to the user before permission is requested:

| Guarantee | Detail |
|---|---|
| **URLs only** | We only scan URLs — we never read your messages |
| **No storage** | No notification content is stored or sent to any server |
| **Local only** | Only the risk decision is saved locally |
| **No network** | Scanning is 100% offline — no URLs are uploaded |
| **Opt-out** | Per-app notification opt-out is available in settings |

---

## 5. Permission Revocation Handling

If the user revokes notification access:

1. `NotificationListenerService.onListenerDisconnected()` is called
2. The service stops processing notifications
3. The feature is disabled gracefully — no crashes
4. The UI shows a "feature disabled" state with a re-enable option
5. The user can re-enable via the onboarding screen or settings

---

## 6. Edge Cases

| Scenario | Behavior |
|---|---|
| Permission never granted | Feature shows disabled state with "Enable" button |
| Permission revoked while app is running | Service disconnects, feature disabled gracefully |
| Permission revoked while app is in background | Feature disabled on next app launch |
| App's own notifications | Ignored — infinite loop prevention |
| Multiple notifications for same URL | Deduplicated — scanned once per 5-minute window |
| Rate limiting | Max N scans per minute to prevent battery drain |

---

## 7. Testing

- Unit test: `NotificationListenerServiceTest.kt` — verifies permission detection
- UI test: `NotificationOnboardingScreenTest.kt` — verifies onboarding flow
- Manual test: Enable/disable notification access and verify feature state
