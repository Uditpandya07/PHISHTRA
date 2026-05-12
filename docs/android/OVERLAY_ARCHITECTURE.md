# Overlay Architecture — UX Layer vs. Network Enforcement

> **Document:** Overlay Architecture & Security Restrictions  
> **Sprint:** 5, Task 5.3 (P10) — Overlay Abuse & Security Restrictions  
> **Agent:** AGENT_ANDROID  
> **Date:** 2026-05-07

---

## 1. Design Principle: Overlays Are UX Only

The PhishGuard Android app uses a **defense-in-depth** architecture where:

| Layer | Mechanism | Enforcement Level |
|-------|-----------|-------------------|
| **Primary** | VPN-level DNS/TLS interception | Network — blocks at packet level |
| **Secondary** | Notification interception | UX — prevents tap-to-open |
| **Tertiary** | Overlay warnings | UX — informs user after block |
| **Quaternary** | Pre-click shield badges | UX — warns before interaction |

**Critical rule:** Overlays are a **user experience (UX) layer only**. They provide visual feedback and override flows, but the actual blocking enforcement happens at the **network level** via the VPN service.

### Why This Matters

1. **Android security restrictions**: On Android 10+ (API 29+), `SYSTEM_ALERT_WINDOW` permission can be restricted or denied. On Android 14+ (API 34+), background activity launch restrictions further limit overlay reliability.

2. **OEM-specific behavior**: Xiaomi, Vivo, Oppo, and Huawei devices may block overlay windows by default, even when `SYSTEM_ALERT_WINDOW` is granted.

3. **Play Store policy**: Google Play Store restricts overlay usage. Overlays must not be used for advertising, clickjacking, or deceptive purposes.

4. **User choice**: Users can revoke `SYSTEM_ALERT_WINDOW` permission at any time via Settings.

### Fallback Chain

When an overlay cannot be displayed:

```
Overlay launch attempt
  ├── Success → User sees warning, can override or go back
  └── Failure (suppressed/denied)
       ├── Retry with exponential backoff (500ms, 1s, 2s) — max 3 attempts
       └── All retries exhausted
            └── Post high-priority notification with "Open Warning" action
                 └── User taps notification → retries overlay
                      └── If still fails → notification-only warning persists
```

---

## 2. Overlay Components

### 2.1 BlockedUrlOverlayActivity

**Purpose:** Full-screen warning when a phishing URL is detected and blocked.

**Triggered by:**
- VPN service (`PhishGuardVpnService.showBlockedUrlOverlay()`)
- Notification tap interceptor (`NotificationTapInterceptor`)

**Configuration:**
- `launchMode="singleTask"` — Only one instance of the overlay exists
- `noHistory="true"` — Overlay is removed from back stack after dismissal
- `excludeFromRecents="true"` — Overlay does not appear in recent apps
- `taskAffinity=""` — Overlay runs in its own task stack

**Window type:**
- Android 11+ (API 30+): `TYPE_APPLICATION_OVERLAY` (when `SYSTEM_ALERT_WINDOW` granted)
- Fallback: Dialog theme (`Theme.PhishGuard.BlockedOverlay`)

### 2.2 ThreatBadgeOverlayService

**Purpose:** Real-time color-coded threat badges (shield icons) drawn over other apps.

**Configuration:**
- `TYPE_APPLICATION_OVERLAY` on Android 8+ (API 26+)
- Touch-transparent (`FLAG_NOT_TOUCH_MODAL`) — badges do not interfere with app usage
- Rate-limited to max 1 update per second
- Destroyed and recreated on configuration changes
- Only visible when there are active badges to display

**Privacy:**
- Only URL strings and bounding box coordinates are tracked
- No screen content text is stored (RULE-P3, RULE-P5)
- Badge data is in-memory only — never persisted to disk
- All data is cleared when the service is stopped

---

## 3. Security Restrictions & Mitigations

### 3.1 SYSTEM_ALERT_WINDOW Permission

| Android Version | Behavior | Mitigation |
|----------------|----------|------------|
| < Android 10 (API 29) | Granted at install time | No special handling needed |
| Android 10-13 (API 29-33) | User must grant via Settings | Prompt user on first overlay use |
| Android 14+ (API 34+) | Restricted for background apps | Use notification fallback |

### 3.2 Background Activity Launch Restrictions

| Android Version | Restriction | Mitigation |
|----------------|-------------|------------|
| Android 10+ (API 29+) | Background apps cannot start activities | Use `NotificationCompat.setFullScreenIntent()` |
| Android 12+ (API 31+) | Notification trampolines restricted | Use `PendingIntent` directly to overlay activity |
| Android 14+ (API 34+) | Full-screen intent permission required | Declare `USE_FULL_SCREEN_INTENT` permission |

### 3.3 Overlay Suppression

When the system or OEM suppresses overlay display:

1. **Detection**: Catch `ActivityNotFoundException`, `SecurityException`, or `WindowManager.BadTokenException` when calling `startActivity()`
2. **Logging**: Log suppression events with domain, error type, and timestamp for diagnostics
3. **Fallback**: Post high-priority notification with warning details
4. **Retry**: Attempt overlay launch again with exponential backoff (up to 3 retries)

---

## 4. Play Store Compliance

### 4.1 Special Use Declarations

The following foreground service types are declared in `AndroidManifest.xml`:

| Service | FGS Type | Declaration |
|---------|----------|-------------|
| `ThreatBadgeOverlayService` | `specialUse` | `on_device_phishing_threat_badge_overlay` |
| `PhishGuardVpnService` | `specialUse` | `on_device_phishing_url_blocking_vpn` |

### 4.2 Overlay Usage Justification

Overlays are used exclusively for:
1. **Blocked URL warnings**: Full-screen warning before a phishing URL opens
2. **Threat badges**: Color-coded shield icons indicating URL risk levels

Overlays are NOT used for:
- Advertising or promotions
- Clickjacking or deceptive UI
- Data collection or analytics
- Any purpose unrelated to phishing protection

### 4.3 Privacy Policy Requirements

The Play Store listing must include:
1. Clear explanation of overlay usage (security warnings only)
2. Statement that no user data is collected via overlays
3. Disclosure of `SYSTEM_ALERT_WINDOW` permission usage
4. Disclosure of `TYPE_APPLICATION_OVERLAY` window type usage
5. Link to full privacy policy

---

## 5. Testing Requirements

| Test | Description | Acceptance Criteria |
|------|-------------|-------------------|
| Overlay Activity launch mode | Verify `singleTask` and `noHistory` | Activity has correct manifest attributes |
| Fallback notification | Verify notification posted when overlay suppressed | Notification appears with "Open Warning" action |
| Badge rate limiting | Verify max 1 update per second | Updates are throttled to 1 Hz |
| Badge touch transparency | Verify badges don't consume touch events | Touches pass through to underlying app |
| Config change handling | Verify overlay survives rotation | Overlay is destroyed and recreated correctly |
| Suppression logging | Verify suppression events are logged | Log entries contain domain, error, timestamp |

---

## 6. Related Files

| File | Role |
|------|------|
| `BlockedUrlOverlayActivity.kt` | Full-screen warning overlay |
| `BlockedUrlOverlayViewModel.kt` | Overlay state machine & retry logic |
| `ThreatBadgeOverlayService.kt` | Real-time threat badge overlay |
| `BadgePositionManager.kt` | Badge position tracking & lifecycle |
| `CanvasBadgeRenderer.kt` | Badge rendering via Canvas API |
| `PhishGuardVpnService.kt` | VPN service with overlay integration |
| `AndroidManifest.xml` | Permission & activity declarations |
