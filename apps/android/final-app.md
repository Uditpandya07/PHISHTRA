# PhishGuard Android App — Final Remediation Plan

> **Date:** 2026-05-07  
> **Scope:** Full audit remediation for Android application  
> **Goal:** Fix all identified issues without compromising core functionality or performance

---

## Table of Contents

1. [Priority 1 — QUIC Protocol Blocking](#priority-1--quic-protocol-blocking)
2. [Priority 2 — VPN Pass-Through & True Forwarding Architecture](#priority-2--vpn-pass-through--true-forwarding-architecture)
3. [Priority 3 — DNS Interception Hardening](#priority-3--dns-interception-hardening)
4. [Priority 4 — TLS SNI Inspection & TCP Stream Reassembly](#priority-4--tls-sni-inspection--tcp-stream-reassembly)
5. [Priority 5 — Packet Fragmentation Handling](#priority-5--packet-fragmentation-handling)
6. [Priority 6 — Overlay Enforcement Reliability](#priority-6--overlay-enforcement-reliability)
7. [Priority 7 — Notification Interception Race Condition](#priority-7--notification-interception-race-condition)
8. [Priority 8 — Browser-Specific Handling](#priority-8--browser-specific-handling)
9. [Priority 9 — Battery Optimization & Service Persistence](#priority-9--battery-optimization--service-persistence)
10. [Priority 10 — Overlay Abuse & Security Restrictions](#priority-10--overlay-abuse--security-restrictions)
11. [Priority 11 — Pre-Click Warning Badges (Enhancement)](#priority-11--pre-click-warning-badges-enhancement)
12. [Priority 12 — TCP Socket Termination & Connection Abort](#priority-12--tcp-socket-termination--connection-abort)
13. [Priority 13 — DNS Sinkholing Implementation](#priority-13--dns-sinkholing-implementation)
14. [Priority 14 — Performance & Memory Optimization](#priority-14--performance--memory-optimization)
15. [Priority 15 — Testing & Validation Strategy](#priority-15--testing--validation-strategy)

---

## Priority 1 — QUIC Protocol Blocking

### Current State
Chrome and other modern browsers aggressively upgrade HTTPS connections to QUIC (HTTP/3) over UDP port 443. The current VPN implementation only inspects TCP port 443 (TLS handshakes). QUIC traffic bypasses all inspection because:
- It uses UDP, not TCP
- It encrypts the handshake (no plaintext SNI)
- It bypasses DNS-based blocking since Chrome resolves DNS internally via DoH/QUIC

### Root Cause
In `VpnPacketForwarder.kt`, the `inspectUdpPacket()` method only intercepts UDP port 53 (DNS). All other UDP traffic, including QUIC on port 443, is passed through without inspection.

### Remediation Plan

#### Step 1.1 — Block UDP Port 443 (QUIC)
**File:** `apps/android/app/src/main/java/com/phishguard/vpn/VpnPacketForwarder.kt`

- Add a `QUIC_PORT = 443` constant in the companion object
- In `inspectUdpPacket()`, add a check: if `dstPort == 443`, return `PacketAction.Drop` (silently drop QUIC packets)
- This forces Chrome to fall back to TCP/TLS which can be inspected

```kotlin
// In inspectUdpPacket(), after the DNS_PORT check:
if (dstPort == QUIC_PORT) {
    Log.i(TAG, "Blocking QUIC packet to force TLS fallback")
    return PacketAction.Drop
}
```

#### Step 1.2 — Add QUIC Blocking Toggle in Settings
**File:** `apps/android/app/src/main/java/com/phishguard/data/entity/SettingsEntity.kt`

- Add a new settings key: `KEY_QUIC_BLOCKING_ENABLED` (default: `true`)
- Add a UI toggle in the VPN settings screen

#### Step 1.3 — Handle QUIC Version Negotiation Packets
Some browsers send QUIC version negotiation packets on UDP port 443 before falling back. Ensure these are also dropped by the same rule.

#### Step 1.4 — Monitor QUIC Fallback Behavior
After blocking QUIC, verify that Chrome successfully falls back to TCP/TLS. On some Chrome versions, QUIC blocking may cause connection delays. Add a 500ms grace period if needed.

---

## Priority 2 — VPN Pass-Through & True Forwarding Architecture

### Current State
The current `VpnPacketForwarder.writePacket()` writes packets back to the TUN interface output stream. This is **incorrect** for pass-through traffic. Writing to the TUN output stream sends packets back to the local device stack, NOT to the internet. The TUN interface is a virtual point-to-point link — packets written to it go back to the kernel for local routing, not to the actual destination.

### Root Cause
In `PhishGuardVpnService.kt`, line 444:
```kotlin
is PacketAction.PassThrough -> {
    packetForwarder.writePacket(outputStream, packet)
}
```
This writes the packet back to TUN, which means the packet never reaches the actual internet destination. The device may loop the packet locally or drop it entirely.

### Remediation Plan

#### Step 2.1 — Implement True Socket Forwarding for TCP
**File:** `apps/android/app/src/main/java/com/phishguard/vpn/VpnPacketForwarder.kt`

Create a new `TcpForwarder` class that:
1. Reads the destination IP and port from the IP/TCP header
2. Opens a real TCP socket to the destination using `Socket(InetAddress, port)`
3. Calls `protect(socket)` on the socket so it bypasses the VPN (prevents loop)
4. Writes the TCP payload to the real socket
5. Reads the response from the real socket
6. Reconstructs the IP/TCP response packet with correct sequence/ack numbers
7. Writes the response back to the TUN output stream

```kotlin
class TcpForwarder(
    private val socketProtector: (Socket) -> Unit
) {
    private val connections = ConcurrentHashMap<ConnectionKey, TcpConnection>()
    
    data class ConnectionKey(val srcIp: Int, val dstIp: Int, val srcPort: Int, val dstPort: Int)
    
    data class TcpConnection(
        val socket: Socket,
        val inputStream: InputStream,
        val outputStream: OutputStream,
        var clientSeq: Int,
        var serverSeq: Int,
        var clientAck: Int,
        var serverAck: Int
    )
    
    fun forwardPacket(packet: ByteArray, ipHeaderLen: Int, transportStart: Int): ByteArray? {
        // Parse connection key from packet
        // Look up or create TCP connection
        // Write payload to real socket
        // Read response
        // Reconstruct IP/TCP response packet
        // Return response packet to write to TUN
    }
}
```

#### Step 2.2 — Implement True UDP Forwarding
For DNS and other UDP traffic, use `DatagramSocket` with `protect()` to forward packets to the real destination and receive responses.

#### Step 2.3 — Connection State Machine
Implement proper TCP state tracking:
- SYN → SYN-ACK → connection established
- FIN/RST → connection teardown
- Sequence number tracking for correct ACK generation
- Connection timeout and cleanup (idle timeout: 60 seconds)

#### Step 2.4 — Protect Forwarded Sockets
All real sockets must be protected via `VpnService.protect()` to prevent infinite loops (the forwarded traffic must bypass the VPN TUN interface).

#### Step 2.5 — Remove Direct TUN Write-Back for Pass-Through
After implementing true forwarding, change `PacketAction.PassThrough` handling to use the forwarder instead of writing directly to TUN.

---

## Priority 3 — DNS Interception Hardening

### Current State
The current DNS interception in `VpnPacketForwarder.kt` intercepts UDP port 53 queries and forwards them to a real DNS server (1.1.1.1). However, modern browsers (especially Chrome) bypass traditional DNS via:
- **DNS-over-HTTPS (DoH)** — DNS queries over TLS on port 443
- **DNS-over-TLS (DoT)** — DNS queries over TLS on port 853
- **Async DNS resolver** — Chrome's internal resolver that may use different ports
- **DNS cache poisoning** — No protection against cached malicious entries

### Remediation Plan

#### Step 3.1 — Block DNS-over-HTTPS (DoH)
**File:** `apps/android/app/src/main/java/com/phishguard/vpn/VpnPacketForwarder.kt`

- Add known DoH provider IPs to a blocklist:
  - Cloudflare: `1.1.1.1`, `1.0.0.1`
  - Google: `8.8.8.8`, `8.8.4.4`
  - Quad9: `9.9.9.9`
  - OpenDNS: `208.67.222.222`, `208.67.220.220`
- In `inspectTcpPacket()`, check if the destination IP matches any DoH provider on port 443
- If detected, return `PacketAction.Drop` to force fallback to system DNS

#### Step 3.2 — Block DNS-over-TLS (DoT)
- Block UDP/TCP port 853 entirely (standard DoT port)
- This prevents apps from using encrypted DNS that bypasses the VPN

#### Step 3.3 — Implement Authoritative DNS Sinkhole
**File:** `apps/android/app/src/main/java/com/phishguard/vpn/DnsPacketParser.kt`

- Add a `generateSinkholeResponse()` method that returns `0.0.0.0` for blocked domains
- This is more authoritative than NXDOMAIN because:
  - NXDOMAIN may cause browsers to try alternative resolvers
  - `0.0.0.0` immediately fails connection attempts
- For allowed domains, forward to the real DNS server and return the real response

#### Step 3.4 — DNS Cache Poisoning Protection
- Add TTL capping for DNS responses (max 300 seconds)
- This prevents malicious DNS entries from being cached long-term
- After the TTL expires, the next query will be re-inspected

#### Step 3.5 — TCP DNS Handling
- Add support for DNS over TCP (standard DNS fallback for large responses)
- Parse TCP DNS messages (prefixed with 2-byte length field)
- Apply the same blocking logic as UDP DNS

#### Step 3.6 — Force System DNS
- In the VPN builder configuration, set DNS servers to `10.0.0.2` (the VPN interface itself)
- Implement a local DNS proxy that handles all DNS resolution
- This gives the app full control over DNS resolution

---

## Priority 4 — TLS SNI Inspection & TCP Stream Reassembly

### Current State
The `TlsSniParser.kt` extracts SNI from TLS ClientHello messages, but it assumes the entire ClientHello fits in a single TCP packet. In reality:
- TLS ClientHello can be fragmented across multiple TCP segments
- TCP may split the handshake at any byte boundary
- The current parser will fail on fragmented packets

### Remediation Plan

#### Step 4.1 — Implement TCP Stream Reassembly
**File:** `apps/android/app/src/main/java/com/phishguard/vpn/VpnPacketForwarder.kt`

Create a `TcpStreamReassembler` class that:
1. Tracks TCP connections by (src_ip, dst_ip, src_port, dst_port)
2. Maintains a buffer for each connection
3. Handles out-of-order packets (TCP may deliver segments in any order)
4. Handles retransmissions (duplicate segments)
5. Provides a callback when a complete TLS record is assembled

```kotlin
class TcpStreamReassembler {
    private val streams = ConcurrentHashMap<ConnectionKey, StreamBuffer>()
    
    data class ConnectionKey(
        val srcIp: Int, val dstIp: Int, 
        val srcPort: Int, val dstPort: Int
    )
    
    data class StreamBuffer(
        val buffer: ByteArrayOutputStream = ByteArrayOutputStream(),
        var expectedSeq: Int = 0,
        val pendingSegments: TreeMap<Int, ByteArray> = TreeMap()
    )
    
    fun addSegment(packet: ByteArray, seqNum: Int, payload: ByteArray): List<ByteArray> {
        // Handle in-order and out-of-order segments
        // Return list of complete TLS records when available
    }
}
```

#### Step 4.2 — Proper TLS ClientHello Parsing
**File:** `apps/android/app/src/main/java/com/phishguard/vpn/TlsSniParser.kt`

- After reassembly, parse the complete TLS record
- Handle TLS 1.3 (which has a different handshake structure)
- Handle TLS 1.2 with session resumption
- Handle Encrypted ClientHello (ECH) — if detected, the connection should be blocked since the SNI is hidden

#### Step 4.3 — Handle TLS Record Boundaries
A single TCP packet may contain:
- Partial TLS record (need more data)
- Multiple TLS records (process all)
- TLS record + next protocol data

The reassembler must handle all these cases.

#### Step 4.4 — Connection Tracking Cleanup
- Remove stale connections after 120 seconds of inactivity
- Limit maximum concurrent tracked connections to 1000
- Use weak references or eviction policies to prevent memory leaks

---

## Priority 5 — Packet Fragmentation Handling

### Current State
The current packet parser assumes `one packet == one complete protocol message`. This is incorrect for:
- IP fragmentation (large packets split at IP layer)
- TCP segmentation (stream split at TCP layer)
- TLS record fragmentation (handshake split across records)

### Root Cause
In `VpnPacketForwarder.kt`, `readPacket()` reads up to MTU (1500 bytes) and processes it as a complete packet. If the original packet was larger than MTU, it would be fragmented by the sender and the fragments would arrive separately.

### Remediation Plan

#### Step 5.1 — IP Fragment Reassembly
**File:** `apps/android/app/src/main/java/com/phishguard/vpn/VpnPacketForwarder.kt`

- Check the IP header's fragment offset and MF (More Fragments) flag
- If fragmented, buffer fragments and reassemble when all are received
- Only inspect the reassembled packet
- Use a timeout (5 seconds) to drop incomplete fragments

```kotlin
data class IpFragment(
    val id: Int,
    val sourceIp: Int,
    val destinationIp: Int,
    val protocol: Int,
    val fragments: TreeMap<Int, ByteArray>,
    val receivedAt: Long
)

class IpReassembler {
    private val fragments = mutableMapOf<Int, IpFragment>()
    private val TIMEOUT_MS = 5000L
    
    fun addFragment(packet: ByteArray): ByteArray? {
        // Parse IP header for fragment info
        // Buffer fragment
        // Return reassembled packet when complete, null otherwise
    }
    
    fun cleanup() {
        // Remove timed-out fragments
    }
}
```

#### Step 5.2 — TCP Segment Reassembly (Linked to Priority 4)
The TCP stream reassembler from Priority 4 handles TCP segmentation. Ensure it's properly integrated.

#### Step 5.3 — Handle Jumbo Frames
Some networks support jumbo frames (>1500 bytes). While Android typically uses standard MTU, the parser should handle up to 9000 bytes gracefully.

#### Step 5.4 — Fragment Eviction Policy
- Maximum 500 concurrent fragment buffers
- Evict oldest fragments first when limit is reached
- Log warning when fragmentation attacks are detected (excessive fragments)

---

## Priority 6 — Overlay Enforcement Reliability

### Current State
The overlay system (`BlockedUrlOverlayActivity`) is **reactive, not preventative**. The flow is:
1. DNS query intercepted → domain found unsafe
2. NXDOMAIN response sent
3. Overlay activity launched
4. **BUT** browser may have already started loading, cached DNS, or used alternative resolution

Additionally, Android 12-15 heavily restricts background activity launches:
- `startActivity()` from a service may be delayed or blocked
- OEMs (Xiaomi, Samsung, Vivo, Oppo) have aggressive background restrictions
- The overlay may appear after the browser has already loaded the page

### Remediation Plan

#### Step 6.1 — Make Overlay Launch More Reliable
**File:** `apps/android/app/src/main/java/com/phishguard/vpn/PhishGuardVpnService.kt`

- Use `NotificationCompat.Builder.setFullScreenIntent()` for critical alerts
- This creates a high-priority notification that can break through Do Not Disturb
- The full-screen intent launches the overlay even when the device is locked

```kotlin
private fun showBlockedUrlOverlay(domain: String, decision: BlockingDecision?) {
    // Create a high-priority notification with fullScreenIntent
    val fullScreenIntent = Intent(this, BlockedUrlOverlayActivity::class.java).apply {
        // ... extras ...
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }
    val pendingIntent = PendingIntent.getActivity(
        this, 0, fullScreenIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    
    val notification = NotificationCompat.Builder(this, CHANNEL_BLOCKED_URL)
        .setSmallIcon(android.R.drawable.ic_dialog_alert)
        .setContentTitle("Phishing URL Blocked")
        .setContentText("PhishGuard blocked access to $domain")
        .setPriority(NotificationCompat.PRIORITY_MAX)
        .setFullScreenIntent(pendingIntent, true)
        .setAutoCancel(true)
        .build()
    
    notificationManager.notify(BLOCKED_URL_NOTIFICATION_ID, notification)
}
```

#### Step 6.2 — Add Overlay Retry Mechanism
- If `startActivity()` fails (throws exception), retry with exponential backoff
- Max 3 retries with 500ms, 1s, 2s delays
- Log failures for diagnostics

#### Step 6.3 — Use TYPE_APPLICATION_OVERLAY Window Type
**File:** `apps/android/app/src/main/java/com/phishguard/ui/blocked/BlockedUrlOverlayActivity.kt`

- On Android 11+, use `WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY` for the overlay window
- This is the only allowed overlay type on modern Android
- Ensure `SYSTEM_ALERT_WINDOW` permission is requested and granted

#### Step 6.4 — Add Browser-Specific Overlay Strategies
- For Chrome: Use Chrome Custom Tabs interception if available
- For Firefox: Use the Firefox extension bridge if installed
- For WebView: Intercept at the application level

#### Step 6.5 — Fallback to Notification-Only Warning
If overlay launch fails after all retries:
- Post a high-priority notification with the warning details
- Include "Open Warning" action button that launches the overlay when tapped
- This ensures the user is always warned, even if the overlay can't appear immediately

---

## Priority 7 — Notification Interception Race Condition

### Current State
`NotificationTapInterceptor.kt` intercepts notification taps via a `BroadcastReceiver`. However:
- The `PendingIntent` fires AFTER the user taps the notification
- The browser launch may already be scheduled by the time the receiver processes the tap
- There's a race between the overlay appearing and the URL opening

### Remediation Plan

#### Step 7.1 — Use PendingIntent with Cancel
**File:** `apps/android/app/src/main/java/com/phishguard/scanner/NotificationTapInterceptor.kt`

- When creating the notification's content intent, use `PendingIntent.getActivity()` with `FLAG_CANCEL_CURRENT`
- This ensures the original intent (which would open the URL) is cancelled
- Replace it with the interceptor's intent

#### Step 7.2 — Add Pre-Emptive URL Blocking
- When a notification with a phishing URL is detected by `NotificationListenerService`:
  1. Immediately add the domain to the VPN blocklist (via `UrlBlockingEngine.blockDomain()`)
  2. This ensures that even if the user taps the notification, the VPN will block the DNS/TLS connection
  3. The overlay then serves as the UX layer, not the enforcement layer

#### Step 7.3 — Notification Action Override
- Instead of intercepting the tap, replace the notification's content intent entirely
- Create a custom notification with:
  - "View Warning" action (opens overlay)
  - "Dismiss" action (logs dismissal)
  - No default content intent (prevents automatic URL opening)

#### Step 7.4 — Track Notification-to-Tap Timing
- Log the time between notification posting and tap interception
- If the tap is processed after the URL has likely opened (e.g., > 2 seconds), show a "URL may have opened" warning instead of a blocking overlay

---

## Priority 8 — Browser-Specific Handling

### Current State
The app treats all browser traffic generically. Different browsers have different behaviors:
- **Chrome**: QUIC, DoH, preconnect, speculative DNS, Safe Browsing, isolated processes
- **Firefox**: DoH (Cloudflare by default), HTTPS-only mode, DNS over HTTPS
- **Samsung Internet**: Built-in ad blocker, Samsung DNS, custom rendering engine
- **Brave**: Shields (built-in ad/tracker blocking), aggressive HTTPS upgrading
- **WebView**: Used by many apps, different networking stack

### Remediation Plan

#### Step 8.1 — Browser Detection Enhancement
**File:** `apps/android/app/src/main/java/com/phishguard/vpn/PhishGuardVpnService.kt`

- Expand the browser detection to include more browser variants
- Add browser-specific configuration profiles:
  - Chrome family: Block QUIC, block DoH IPs, handle speculative connections
  - Firefox family: Block DoH (default Cloudflare), handle HTTPS-only mode
  - Samsung Internet: Handle Samsung DNS, block Samsung-specific QUIC
  - Brave: Handle aggressive HTTPS upgrading, built-in shields

#### Step 8.2 — Chrome-Specific Handling
- Block Chrome's QUIC (UDP 443) — **critical**
- Block Chrome's DoH providers (8.8.8.8, 8.8.4.4 on port 443)
- Handle Chrome's speculative preconnect (may open connections before user clicks)
- Handle Chrome's prerendering (may fully render pages before navigation)

#### Step 8.3 — Firefox-Specific Handling
- Block Firefox's default DoH (Cloudflare: 1.1.1.1, 1.0.0.1 on port 443)
- Handle Firefox's HTTPS-only mode (may refuse to load HTTP sites)
- Handle Firefox's DNS over HTTPS settings

#### Step 8.4 — WebView Handling
- WebView inherits the host app's network configuration
- Some apps use WebView with custom DNS settings
- Ensure the VPN intercepts WebView traffic at the network level (which it does, since it's a system-wide VPN)

#### Step 8.5 — Browser Capability Detection
- Detect which browsers are installed and their versions
- Apply browser-specific rules only for installed browsers
- Log browser detection results for diagnostics

---

## Priority 9 — Battery Optimization & Service Persistence

### Current State
The app uses foreground services (VPN, Notification Listener, Accessibility Service) which are critical for protection. However:
- OEMs aggressively kill background services on many devices
- Doze mode restricts network access and alarms
- VPN auto-recovery is not implemented
- Foreground service restart hardening is minimal

### Remediation Plan

#### Step 9.1 — Battery Optimization Exclusion
**File:** `apps/android/app/src/main/java/com/phishguard/PhishGuardApp.kt`

- On first launch, request the user to disable battery optimization for the app
- Use `PowerManager.isIgnoringBatteryOptimizations()` to check
- Use `Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` intent to request

```kotlin
private fun requestBatteryOptimizationExclusion() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        val powerManager = getSystemService(Context.POWER_SERVICE) as PowerManager
        if (!powerManager.isIgnoringBatteryOptimizations(packageName)) {
            val intent = Intent(
                Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                Uri.parse("package:$packageName")
            )
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            startActivity(intent)
        }
    }
}
```

#### Step 9.2 — VPN Auto-Recovery
**File:** `apps/android/app/src/main/java/com/phishguard/vpn/PhishGuardVpnService.kt`

- Implement a watchdog timer that checks VPN health every 30 seconds
- If the VPN stops unexpectedly (e.g., killed by OEM), restart it automatically
- Use `AlarmManager` with `setExactAndAllowWhileIdle()` for reliable scheduling
- Max 5 restart attempts with exponential backoff (30s, 1m, 2m, 4m, 8m)

```kotlin
class VpnWatchdog(private val context: Context) {
    private val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    private var restartAttempts = 0
    
    fun scheduleHealthCheck() {
        val intent = Intent(context, VpnWatchdogReceiver::class.java)
        val pendingIntent = PendingIntent.getBroadcast(
            context, 0, intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        alarmManager.setExactAndAllowWhileIdle(
            AlarmManager.ELAPSED_REALTIME_WAKEUP,
            SystemClock.elapsedRealtime() + 30000,
            pendingIntent
        )
    }
    
    fun onVpnStoppedUnexpectedly() {
        if (restartAttempts < 5) {
            val delay = (30000L * Math.pow(2.0, restartAttempts.toDouble())).toLong()
            // Schedule restart with exponential backoff
            restartAttempts++
        }
    }
}
```

#### Step 9.3 — Foreground Service Notification Priority
- Use `IMPORTANCE_LOW` for VPN notification (to minimize user annoyance)
- But use `IMPORTANCE_HIGH` for error notifications (to alert user if protection stops)
- Add "Restart VPN" action button to error notifications

#### Step 9.4 — Doze Mode Handling
- Use `PowerManager.WakeLock` for critical operations (packet processing)
- Release wake lock immediately after processing to save battery
- Use `WorkManager` with `NetworkType.CONNECTED` constraint for non-critical tasks

#### Step 9.5 — OEM-Specific Handling
- Detect OEM (Xiaomi, Samsung, Vivo, Oppo, Huawei) and apply specific workarounds
- For Xiaomi: Guide user to disable MIUI optimization for the app
- For Samsung: Guide user to put app in "Never Sleeping Apps" list
- For Huawei: Guide user to disable "Startup Manager" for the app
- For Vivo/Oppo: Guide user to disable "Freeze" or "Auto-Start" management

#### Step 9.6 — Service Death Monitoring
- Use `JobScheduler` with a periodic (15-minute) health check job
- If the VPN service is not running when the job executes, restart it
- Log service death events for diagnostics

---

## Priority 10 — Overlay Abuse & Security Restrictions

### Current State
The app uses `SYSTEM_ALERT_WINDOW` permission for overlays. This permission is increasingly restricted:
- Android 10+: `TYPE_APPLICATION_OVERLAY` is the only allowed overlay type
- Some devices throttle overlays or hide them over browser UIs
- Google Play may restrict apps that use overlays for security purposes
- Overlays may be suppressed during sensitive actions (e.g., entering passwords)

### Remediation Plan

#### Step 10.1 — Minimize Overlay Dependence
- Treat overlays as a **UX layer**, not an enforcement layer
- The primary enforcement should be at the network level (VPN blocking)
- Overlays should only inform the user, not be the sole blocking mechanism

#### Step 10.2 — Use Activity-Based Overlay (Already Implemented)
- The current `BlockedUrlOverlayActivity` uses `Theme.PhishGuard.BlockedOverlay` which is an Activity, not a system overlay
- This is the correct approach — Activities are more reliable than system overlays
- Ensure the Activity uses `singleTask` launch mode and `noHistory=true`

#### Step 10.3 — Handle Overlay Suppression
- If `startActivity()` for the overlay fails, fall back to notification-only warning
- Log overlay suppression events for diagnostics
- Consider using `NotificationCompat.Builder.setFullScreenIntent()` as alternative

#### Step 10.4 — Threat Badge Overlay Optimization
**File:** `apps/android/app/src/main/java/com/phishguard/scanner/ThreatBadgeOverlayService.kt`

- Ensure the badge overlay uses `TYPE_APPLICATION_OVERLAY` (Android 10+)
- Make the overlay touch-transparent (already implemented)
- Limit badge updates to max 1 per second to prevent jank
- Destroy and recreate the overlay when the device configuration changes

#### Step 10.5 — Play Store Compliance
- Ensure all overlay usage is documented in the Play Store listing
- The `PROPERTY_SPECIAL_USE_FGS_SUBTYPE` declarations in the manifest are correct
- Add a privacy policy section explaining overlay usage

---

## Priority 11 — Pre-Click Warning Badges (Enhancement)

### Current State
The app currently detects threats reactively (after the user taps/clicks). A valuable enhancement would be to show warning badges **before** the user clicks on a link.

### Remediation Plan

#### Step 11.1 — Accessibility Service URL Detection
**File:** `apps/android/app/src/main/java/com/phishguard/scanner/ScreenMonitorAccessibilityService.kt`

- The Accessibility Service already detects URLs on screen
- Add real-time scanning of detected URLs before the user interacts with them
- Cache scan results so they're available instantly when the user taps

#### Step 11.2 — Badge Overlay Integration
- When a URL is detected on screen and scanned:
  - Safe: Show green shield badge
  - Suspicious: Show yellow/orange shield badge
  - Dangerous: Show red shield badge
- Badges should appear near the detected URL
- Badges should be touch-transparent (don't interfere with clicking)

#### Step 11.3 — Pre-Click Blocking
- If the user's finger approaches a dangerous URL (detected via accessibility gesture events):
  - Show a warning tooltip
  - Or intercept the click via accessibility gesture interception
- This is an advanced feature that requires careful implementation

#### Step 11.4 — Performance Considerations
- Scanning all URLs on screen could be CPU-intensive
- Implement a debounce mechanism (scan URLs only when the screen content stabilizes)
- Cache scan results aggressively (5-minute TTL)
- Limit concurrent scans to 3

---

## Priority 12 — TCP Socket Termination & Connection Abort

### Current State
The current implementation sends a TCP RST packet when blocking a TLS connection. However:
- The RST packet is written to the TUN interface, which may not properly terminate the connection
- The browser may ignore the RST and retry
- There's no mechanism to abort connections at the socket level

### Remediation Plan

#### Step 12.1 — Improve TCP RST Generation
**File:** `apps/android/app/src/main/java/com/phishguard/vpn/VpnPacketForwarder.kt`

- Ensure the RST packet has correct sequence and acknowledgment numbers
- Send RST in both directions (client→server and server→client)
- Send multiple RST packets (3 with 100ms intervals) to ensure delivery

```kotlin
fun buildTcpRstBothDirections(originalPacket: ByteArray, transportStart: Int): Pair<ByteArray, ByteArray> {
    val clientRst = buildTcpRst(originalPacket, transportStart)
    // Build server-to-client RST by swapping IPs and ports
    val serverRst = buildTcpRst(originalPacket, transportStart, reverse = true)
    return Pair(clientRst, serverRst)
}
```

#### Step 12.2 — Implement Connection Tracking for Abort
- Track all TCP connections that pass through the VPN
- When a domain is blocked, abort all active connections to that domain
- Send RST packets for each tracked connection

#### Step 12.3 — DNS Sinkhole for Immediate Failure
- For blocked domains, return `0.0.0.0` as the DNS response
- This causes the connection to fail immediately at the socket level
- The browser receives a "connection refused" error, which is more definitive than NXDOMAIN

#### Step 12.4 — Connection Abort on Blocklist Update
- When a domain is added to the blocklist (e.g., via real-time scan):
  1. Immediately abort all active TCP connections to that domain
  2. Send RST packets for each connection
  3. Clear any cached DNS entries for the domain
  4. This ensures the browser can't continue loading a page that was just found to be unsafe

---

## Priority 13 — DNS Sinkholing Implementation

### Current State
The current DNS blocking returns NXDOMAIN (domain not found). While this works for most browsers, some browsers may:
- Try alternative DNS resolvers
- Use cached DNS entries
- Fall back to DoH/DoT
- Show a "server not found" error that still allows the page to partially load

### Remediation Plan

#### Step 13.1 — Implement DNS Sinkhole
**File:** `apps/android/app/src/main/java/com/phishguard/vpn/DnsPacketParser.kt`

- Add a `generateSinkholeResponse()` method that returns `0.0.0.0` for A records and `::` for AAAA records
- This is more effective than NXDOMAIN because:
  - The browser immediately gets an IP address
  - The connection attempt fails at the TCP level (connection refused)
  - The browser doesn't retry with alternative resolvers

```kotlin
fun generateSinkholeResponse(query: DnsQuery): ByteArray {
    val sinkholeIp = InetAddress.getByName("0.0.0.0")
    return generateResponse(query, RCODE_NOERROR, listOf(sinkholeIp))
}
```

#### Step 13.2 — Configurable Sinkhole IP
- Allow the user to configure the sinkhole IP (default: `0.0.0.0`)
- Some users may prefer `127.0.0.1` (localhost) for debugging
- Some may prefer a specific IP that shows a "blocked" page

#### Step 13.3 — Sinkhole with HTTP Redirect
- For advanced users, set up a local HTTP server on the sinkhole IP
- When the browser connects to the sinkhole, serve a "Blocked by PhishGuard" page
- This provides a better user experience than a connection error

#### Step 13.4 — DNS Response Caching Prevention
- Set TTL to 0 in sinkhole responses
- This prevents the browser from caching the sinkhole response
- Ensures the next query is re-inspected (in case the domain was removed from the blocklist)

---

## Priority 14 — Performance & Memory Optimization

### Current State
The VPN service processes every packet on the device. Without proper optimization, this can cause:
- Increased battery drain
- Network latency
- CPU spikes during high traffic
- Memory leaks from connection tracking

### Remediation Plan

#### Step 14.1 — Packet Processing Optimization
**File:** `apps/android/app/src/main/java/com/phishguard/vpn/PhishGuardVpnService.kt`

- Current: Processes up to 100 packets per cycle with 10ms delay
- Optimize: Use adaptive polling based on traffic volume
  - Low traffic: 50ms delay (save battery)
  - High traffic: 5ms delay (reduce latency)
- Use `epoll` or `select` for I/O multiplexing instead of busy-polling

```kotlin
// Adaptive polling
private var pollIntervalMs = 10L
private var packetsPerCycle = 100

private fun adjustPollRate(packetsProcessed: Int) {
    when {
        packetsProcessed > 80 -> {
            pollIntervalMs = 5L  // High traffic, reduce latency
            packetsPerCycle = 200
        }
        packetsProcessed < 20 -> {
            pollIntervalMs = 50L // Low traffic, save battery
        }
    }
}
```

#### Step 14.2 — Memory-Efficient Connection Tracking
- Use `ConcurrentHashMap` with maximum size limits for all caches:
  - TCP connection tracking: max 1000 entries
  - IP fragment reassembly: max 500 entries
  - DNS cache: max 500 entries
  - Blocking event log: max 1000 entries
- Implement LRU eviction for all caches
- Use `WeakReference` where appropriate to prevent memory leaks

#### Step 14.3 — Reduce Object Allocation
- Reuse `ByteArray` buffers instead of allocating new ones for each packet
- Use object pooling for frequently created objects (packet headers, etc.)
- Avoid boxing/unboxing of primitive types in hot paths

```kotlin
// Buffer pool for packet processing
object PacketBufferPool {
    private val pool = java.util.ArrayDeque<ByteArray>()
    private const val MAX_POOL_SIZE = 50
    private const val BUFFER_SIZE = 2048
    
    @Synchronized
    fun acquire(): ByteArray {
        return pool.pollLast() ?: ByteArray(BUFFER_SIZE)
    }
    
    @Synchronized
    fun release(buffer: ByteArray) {
        if (pool.size < MAX_POOL_SIZE) {
            pool.offer(buffer)
        }
    }
}
```

#### Step 14.4 — Optimize DNS Parsing
- Cache parsed DNS query results for repeated queries (same domain within 5 seconds)
- Use primitive operations instead of `ByteBuffer` allocations in hot paths
- Pre-compute DNS response templates for common blocking scenarios

#### Step 14.5 — Reduce JNI Overhead
- Batch scan requests to the Rust scanner (process multiple domains in one JNI call)
- Cache scan results aggressively (5-minute TTL, 500-entry max)
- Use `runBlocking` only when absolutely necessary (DNS response timeout)

#### Step 14.6 — Battery Impact Mitigation
- Use `BatteryManager` to monitor battery level
- At low battery (< 20%): Reduce packet processing frequency, increase poll interval
- At critical battery (< 5%): Pause non-essential features (badge overlay, clipboard monitor)
- Resume normal operation when battery is charging or above 20%

#### Step 14.7 — Network Latency Optimization
- Process DNS responses with highest priority (lowest latency impact)
- Use non-blocking I/O where possible
- Implement connection pooling for forwarded TCP connections
- Measure and log packet processing latency for diagnostics

---

## Priority 15 — Testing & Validation Strategy

### Current State
The app lacks comprehensive testing for the VPN interception pipeline. Without proper testing, regressions are likely when implementing the above changes.

### Remediation Plan

#### Step 15.1 — Unit Tests for Packet Parsing
**File:** `apps/android/app/src/test/java/com/phishguard/vpn/`

Create unit tests for:
- `DnsPacketParser`: Test parsing of valid/invalid DNS queries, NXDOMAIN generation, sinkhole generation, response forwarding
- `TlsSniParser`: Test extraction of SNI from valid TLS ClientHello, fragmented ClientHello, TLS 1.2 vs 1.3, invalid packets
- `VpnPacketForwarder`: Test packet inspection logic, UDP/TCP routing, RST generation

#### Step 15.2 — Integration Tests for VPN Pipeline
- Create test VPN service that captures packets from known test URLs
- Verify that blocked domains receive NXDOMAIN/sinkhole responses
- Verify that allowed domains receive valid DNS responses
- Verify that QUIC packets are dropped
- Verify that DoH/DoT connections are blocked

#### Step 15.3 — Browser Compatibility Tests
Test with each major browser:
- Chrome: Verify QUIC fallback, DoH blocking, SNI inspection
- Firefox: Verify DoH blocking, HTTPS-only mode handling
- Samsung Internet: Verify Samsung DNS handling
- Brave: Verify shield compatibility
- WebView: Verify in-app browser handling

#### Step 15.4 — Performance Benchmarks
- Measure packet processing latency (target: < 1ms per packet)
- Measure battery drain (target: < 5% additional drain per hour of browsing)
- Measure memory usage (target: < 50MB additional RAM)
- Measure network latency impact (target: < 10ms additional latency)

#### Step 15.5 — Device Compatibility Matrix
Test on a range of devices:
- Google Pixel (stock Android): 6, 7, 8, 9 (Android 13-15)
- Samsung Galaxy: S21, S22, S23, S24 (One UI)
- Xiaomi: Redmi Note series (MIUI)
- OnePlus: 10, 11, 12 (OxygenOS)
- Nothing Phone (stock-like Android)

#### Step 15.6 — Regression Test Suite
- Create automated tests for each priority item
- Run tests before and after each change to verify no regressions
- Test edge cases: no internet, airplane mode, VPN conflict, device rotation, app kill/restart

#### Step 15.7 — Security Testing
- Verify that the VPN cannot be bypassed by malicious apps
- Test with known phishing URLs to verify blocking
- Test with legitimate URLs to verify no false positives
- Test with encrypted DNS (DoH, DoT) to verify blocking
- Test with QUIC-enabled browsers to verify fallback

---

## Implementation Order & Dependencies

The priorities should be implemented in the following order due to dependencies:

| Phase | Priority | Description | Dependencies |
|-------|----------|-------------|--------------|
| **Phase 1** | P1 | QUIC Protocol Blocking | None |
| **Phase 1** | P3 | DNS Interception Hardening | None |
| **Phase 1** | P13 | DNS Sinkholing | P3 |
| **Phase 2** | P5 | Packet Fragmentation Handling | None |
| **Phase 2** | P4 | TLS SNI Inspection & TCP Reassembly | P5 |
| **Phase 3** | P2 | VPN Pass-Through & True Forwarding | P4, P5 |
| **Phase 3** | P12 | TCP Socket Termination | P2 |
| **Phase 4** | P6 | Overlay Enforcement Reliability | P1, P3 |
| **Phase 4** | P7 | Notification Interception Race Condition | None |
| **Phase 5** | P8 | Browser-Specific Handling | P1, P3, P4 |
| **Phase 5** | P9 | Battery Optimization & Service Persistence | None |
| **Phase 5** | P10 | Overlay Abuse & Security Restrictions | P6 |
| **Phase 6** | P11 | Pre-Click Warning Badges (Enhancement) | P8 |
| **Phase 6** | P14 | Performance & Memory Optimization | All |
| **Phase 6** | P15 | Testing & Validation | All |

---

## Risk Assessment

| Risk | Impact | Likelihood | Mitigation |
|------|--------|------------|------------|
| QUIC blocking breaks legitimate apps | Medium | Low | Add per-app QUIC exception list |
| TCP forwarding introduces latency | High | Medium | Optimize with connection pooling |
| DNS sinkhole causes false positives | High | Low | Implement allowlist override |
| OEM kills VPN service | Critical | High | Implement watchdog + auto-recovery |
| Overlay fails on Android 15+ | Medium | Medium | Use full-screen intent fallback |
| Memory leak from connection tracking | Medium | Medium | Implement LRU eviction + limits |
| Battery drain from packet processing | Medium | Medium | Adaptive polling + low-power mode |

---

## Success Criteria

The remediation will be considered successful when:

1. **QUIC blocking**: Chrome falls back to TCP/TLS when QUIC is blocked
2. **DNS enforcement**: Blocked domains receive sinkhole responses; allowed domains resolve normally
3. **TLS inspection**: SNI is correctly extracted from fragmented TLS handshakes
4. **Packet forwarding**: All non-blocked traffic reaches its destination with < 10ms additional latency
5. **Overlay reliability**: Overlay appears within 500ms of blocking decision on 95% of devices
6. **Service persistence**: VPN service stays running for 24+ hours without interruption
7. **Battery impact**: Less than 5% additional battery drain per hour of active browsing
8. **Memory usage**: Less than 50MB additional RAM consumption
9. **No false positives**: Legitimate domains are never blocked
10. **No regressions**: All existing features continue to work correctly

---

## Appendix: Key Files Reference

| File | Purpose | Priority Impact |
|------|---------|-----------------|
| `PhishGuardVpnService.kt` | VPN service lifecycle, packet processing loop | P1, P2, P5, P6, P9, P14 |
| `VpnPacketForwarder.kt` | Packet inspection, forwarding, blocking | P1, P2, P3, P4, P5, P12 |
| `DnsPacketParser.kt` | DNS query parsing, response generation | P3, P13 |
| `TlsSniParser.kt` | TLS SNI extraction from ClientHello | P4 |
| `UrlBlockingEngine.kt` | Blocking decision logic, cache management | P3, P13, P14 |
| `VpnStatusManager.kt` | VPN state management, notifications | P9 |
| `NotificationTapInterceptor.kt` | Notification tap interception | P7 |
| `BlockedUrlOverlayActivity.kt` | Blocked URL warning overlay UI | P6, P10 |
| `BlockedUrlOverlayViewModel.kt` | Override flow state machine | P6 |
| `ProactiveFeatureCoordinator.kt` | Cross-feature coordination | P9 |
| `PhishGuardApp.kt` | Application initialization | P9 |
| `AndroidManifest.xml` | Service/activity declarations | P6, P9, P10 |
| `build.gradle.kts` | Build configuration | P14 |
| `ScreenMonitorAccessibilityService.kt` | Accessibility-based URL detection | P11 |
| `ThreatBadgeOverlayService.kt` | On-screen threat badge display | P10, P11 |
| `NotificationListenerService.kt` | Notification interception | P7 |
| `SharedScanResultCache.kt` | Cross-feature scan result sharing | P14 |
| `SettingsEntity.kt` | Settings keys and defaults | P1, P3, P9 |
| `AllowlistCache.kt` / `BlocklistCache.kt` | Domain list management | P3, P13 |
| `VpnBroadcastReceiver.kt` | VPN control broadcasts | P9 |
| `VpnStatsActivity.kt` | VPN statistics display | P9 |
| `RustBridge.kt` | JNI bridge to Rust scanner | P14 |
| `ScannerService.kt` | URL scanning service | P11, P14 |
| `AppMonitoringSyncManager.kt` | Monitoring state management | P9 |
| `PauseMonitoringNotificationManager.kt` | Pause/resume notifications | P9 |
| `ScreenContentPrivacyManager.kt` | Screen content privacy | P11 |
| `CrashHandler.kt` | Crash diagnostics | P9 |
| `DiagnosticsExporter.kt` | Diagnostic data export | P9 |
| `BootReceiver.kt` | Boot-time service restart | P9 |
| `VpnWatchdogReceiver.kt` | VPN health check (NEW) | P9 |
| `TcpForwarder.kt` | TCP socket forwarding (NEW) | P2 |
| `TcpStreamReassembler.kt` | TCP stream reassembly (NEW) | P4 |
| `IpReassembler.kt` | IP fragment reassembly (NEW) | P5 |
| `DnsProxy.kt` | Local DNS proxy (NEW) | P3 |
| `QuicBlocker.kt` | QUIC protocol blocker (NEW) | P1 |
| `ConnectionTracker.kt` | Connection tracking (NEW) | P12 |
| `PacketBufferPool.kt` | Buffer pooling (NEW) | P14 |
| `VpnWatchdog.kt` | Watchdog timer (NEW) | P9 |
| `OemCompatibility.kt` | OEM-specific handling (NEW) | P9 |
| `BrowserProfile.kt` | Browser-specific profiles (NEW) | P8 |
| `PreClickShield.kt` | Pre-click warning system (NEW) | P11 |
| `SinkholeServer.kt` | Local sinkhole HTTP server (NEW) | P13 |
| `BatteryAwareScheduler.kt` | Battery-aware processing (NEW) | P14 |
| `network_security_config.xml` | Network security configuration | P3 |
| `accessibility_service_config.xml` | Accessibility service configuration | P11 |
| `data_extraction_rules.xml` | Data extraction rules | P9 |
| `file_provider_paths.xml` | File provider paths | P9 |
| `proguard-rules.pro` | ProGuard/R8 rules | P14 |
| `themes.xml` | App theme definitions | P6, P10 |
| `strings.xml` | String resources | P6, P9 |
| `colors.xml` | Color resources | P6 |

---

*End of Remediation Plan*


