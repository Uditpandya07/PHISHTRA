# scripts/generator/section4_android.py
"""Section 4.4: Android Security Client."""

from .common import code_block

def generate_section4_android() -> str:
    return f"""---

### 4.4 Android Security Client (`apps/android/`)

The Phishtra Android application is engineered in Kotlin 2.0 and Jetpack Compose for Android 8.0+ (API 26 to 35). It provides system-wide URL protection through a local loopback VPN service, real-time screen inspection via an Accessibility Service, incoming chat scanning via a Notification Listener Service, CameraX-powered QR code analysis, and Android Share Target integration.

```
apps/android/app/src/main/java/com/phishguard/
├── MainActivity.kt             # Jetpack Compose single-activity container
├── PhishGuardApp.kt            # Application singleton, dependency container & lifecycle
├── PhishGuardNavHost.kt        # Compose Navigation destination graph
├── data/                       # Local Persistence (AndroidX Room v4)
│   ├── AppDatabase.kt          # Room Database singleton & migration coordinator
│   ├── dao/                    # Data Access Objects (AllowBlock, ScanHistory, ThreatHistory, etc.)
│   └── entity/                 # Room entities (ScanHistoryEntity, ThreatHistoryEntity, etc.)
├── scanner/                    # Core Scanning & Proactive Sensor Subsystem
│   ├── RustBridge.kt           # JNI native interface to libpg_ffi.so with LRU cache
│   ├── ScannerService.kt       # Kotlin coroutine scanner facade
│   ├── ScreenMonitorService.kt # AccessibilityService for on-screen text inspection
│   ├── NotificationListenerService.kt # SMS & Chat notification interceptor
│   ├── ClipboardMonitor.kt     # System clipboard change detector
│   ├── PreClickShield.kt       # Fast pre-open link evaluator
│   ├── AccessibilityNodeParser.kt # AccessibilityNodeInfo tree parser
│   ├── BadgePositionManager.kt # Calculates on-screen threat badge coordinate vectors
│   └── CanvasBadgeRenderer.kt  # Custom Canvas overlay badge renderer
├── vpn/                        # Local Loopback TUN VPN Interception Stack
│   ├── PhishGuardVpnService.kt # Android VpnService implementation & TUN FD manager
│   ├── AuthoritativeForwarder.kt # Authoritative TCP/IP socket forwarding stack
│   ├── UrlBlockingEngine.kt    # In-memory domain allowlist/blocklist matcher
│   ├── DnsProxy.kt             # UDP Port 53 DNS interceptor & sinkhole injector
│   ├── DnsPacketParser.kt      # RFC 1035 wire-format DNS packet parser
│   ├── TcpForwarder.kt         # Raw TCP stream forwarder
│   ├── TcpStreamReassembler.kt # Reassembles fragmented TCP packets into contiguous buffers
│   ├── TlsSniParser.kt         # Extracts Server Name Indication from TLS ClientHello
│   ├── ConnectionTracker.kt    # Tracks active sockets; terminates via bidirectional RST
│   ├── DohEndpointBlocker.kt   # Blocks known DNS-over-HTTPS fallback IP addresses
│   ├── QuicBlocker.kt          # Forces HTTP/3 QUIC traffic to fallback to inspectable TCP
│   ├── OemCompatibility.kt     # Workarounds for Xiaomi, Samsung, and Huawei battery killers
│   └── VpnStatusManager.kt     # Unified foreground notification & VPN health state
└── ui/                         # Jetpack Compose UI Screens
    ├── scanner/                # Manual URL paste & scan interface
    ├── result/                 # Detailed risk score breakdown & explanation screen
    ├── history/                # Paginated local scan history
    ├── threat/                 # Unified proactive threat dashboard
    ├── allowblock/             # Custom domain allow/block management
    ├── settings/               # App configuration & retention controls
    ├── qr/                     # CameraX QR scanner with real-time bounding box
    ├── share/                  # Modal bottom sheet for shared URLs
    └── blocked/                # Full-screen interstitial blocked overlay activity
```

---

#### 4.4.1 JNI Native Bridge (`RustBridge.kt`)
- **File Path**: `apps/android/app/src/main/java/com/phishguard/scanner/RustBridge.kt`
- **Purpose**: Bridges Kotlin coroutines with the compiled Rust C-ABI engine (`libpg_ffi.so`). Implements an LRU cache (500 entries, 300s TTL) to eliminate repetitive JNI crossings for identical URLs.
- **Native Methods**:
  - `external fun nInitScanner(): Int`
  - `external fun nScanUrl(url: String, context: Byte): Long`
  - `external fun nScanBatch(batchJson: String): Long`
  - `external fun nVersion(): Long`
  - `external fun nFreeString(ptr: Long)`
  - `external fun nGetStringLength(ptr: Long): Int`
  - `external fun nReadString(ptr: Long, buffer: ByteArray, length: Int)`

##### Full Source Code Injection: `apps/android/app/src/main/java/com/phishguard/scanner/RustBridge.kt`
{code_block("apps/android/app/src/main/java/com/phishguard/scanner/RustBridge.kt", "kotlin")}

---

#### 4.4.2 Android Room Database & Persistence Layer (`com.phishguard.data`)
- **File Path**: `apps/android/app/src/main/java/com/phishguard/data/AppDatabase.kt` and `entity/*`
- **Database Version**: 4
- **Schema Management**: Verified via JSON schema contract files.

##### Full Source Code Injection: `apps/android/app/src/main/java/com/phishguard/data/AppDatabase.kt`
{code_block("apps/android/app/src/main/java/com/phishguard/data/AppDatabase.kt", "kotlin")}

##### Full Source Code Injection: `apps/android/app/src/main/java/com/phishguard/data/entity/ScanHistoryEntity.kt`
{code_block("apps/android/app/src/main/java/com/phishguard/data/entity/ScanHistoryEntity.kt", "kotlin")}

##### Full Source Code Injection: `apps/android/app/src/main/java/com/phishguard/data/entity/ThreatHistoryEntity.kt`
{code_block("apps/android/app/src/main/java/com/phishguard/data/entity/ThreatHistoryEntity.kt", "kotlin")}

##### Full Source Code Injection: `apps/android/app/src/main/java/com/phishguard/data/entity/AllowBlockEntity.kt`
{code_block("apps/android/app/src/main/java/com/phishguard/data/entity/AllowBlockEntity.kt", "kotlin")}

##### Full Source Code Injection: `apps/android/app/src/main/java/com/phishguard/data/entity/SettingsEntity.kt`
{code_block("apps/android/app/src/main/java/com/phishguard/data/entity/SettingsEntity.kt", "kotlin")}

---

#### 4.4.3 Loopback VPN Interception & Blocking Stack (`com.phishguard.vpn`)
- **File Path**: `apps/android/app/src/main/java/com/phishguard/vpn/UrlBlockingEngine.kt`, `AuthoritativeForwarder.kt`, `PhishGuardVpnService.kt`
- **Technical Operation**:
  1. The VPN creates a TUN virtual network interface routing device IP packets into the application.
  2. UDP Port 53 packets are captured by `DnsProxy`. Blocked domains receive an immediate synthesized DNS `A` record response pointing to `0.0.0.0`.
  3. TCP Port 443 packets pass through `TcpStreamReassembler`. When a TLS `ClientHello` is assembled, `TlsSniParser` extracts the Server Name Indication (SNI) string.
  4. If the SNI matches a blocked domain in `UrlBlockingEngine`, `ConnectionTracker` immediately injects bidirectional TCP `RST` packets to terminate the socket and opens `BlockedUrlOverlayActivity` to notify the user.

##### Full Source Code Injection: `apps/android/app/src/main/java/com/phishguard/vpn/UrlBlockingEngine.kt`
{code_block("apps/android/app/src/main/java/com/phishguard/vpn/UrlBlockingEngine.kt", "kotlin")}
"""

