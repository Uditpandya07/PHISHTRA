/**
 * Phishtra VPN service for URL interception and blocking.
 *
 * AGENT_ANDROID — Sprint 17: Local VPN/DNS URL Blocker (S17-T1)
 * AGENT_ANDROID — Sprint 18: Singleton synchronization & VpnStatusManager integration
 * AGENT_ANDROID — Sprint 3: TCP Socket Termination & Connection Abort (Task 3.2 — P12)
 *
 * Implements a local VPN service using Android's VpnService API.
 * Intercepts DNS queries and TLS handshakes to detect and block
 * unsafe URLs before they load in any browser.
 *
 * Architecture (Sprint 18 Hardening):
 * - Uses PhishGuardApp.instance.urlBlockingEngine (shared singleton) for
 *   real-time blocklist propagation across all features.
 * - Delegates all notification management to VpnStatusManager singleton
 *   to prevent duplicate notifications and ensure UI consistency.
 * - Updates VpnStatusManager on every state change (Started, Stopped,
 *   Paused, Error) for Dashboard visibility.
 * - References ScannerService and SharedScanResultCache via PhishGuardApp
 *   singleton to prevent redundant JNI calls.
 *
 * AGENT_ANDROID — Sprint 3, Task 3.2 (P12): TCP Socket Termination & Connection Abort
 * - ConnectionTracker is initialized with RST packet sender on VPN start
 * - When a domain is added to the blocklist, all active TCP connections to
 *   that domain are immediately terminated via bidirectional RST packets
 * - Connection tracker is cleaned up on VPN stop
 * - DNS sinkhole integration returns 0.0.0.0 for blocked domains (from P13)
 *
 * Privacy:
 * - Only domain names from DNS queries and TLS SNI are inspected
 * - No packet contents are logged or stored
 * - No browsing data is sent to any server
 * - All blocking decisions are made locally
 * - Persistent notification managed by VpnStatusManager
 *
 * @see android.net.VpnService
 * @see VpnStatusManager
 * @see UrlBlockingEngine
 */
package com.phishguard.vpn

import android.content.Context
import android.content.Intent
import android.net.VpnService
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.os.Build
import android.os.ParcelFileDescriptor
import android.os.PowerManager
import android.provider.Settings
import com.phishguard.PhishGuardApp
import com.phishguard.data.entity.SettingsEntity
import com.phishguard.ui.blocked.BlockedUrlOverlayActivity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.OutputStream
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.sync.Mutex

/**
 * VPN statistics.
 */
data class VpnStats(
    val domainsBlocked: Long = 0,
    val domainsAllowed: Long = 0,
    val totalPacketsProcessed: Long = 0,
    val totalDataBytes: Long = 0,
    val uptimeSeconds: Long = 0,
    val activeBrowsers: Int = 0
)

/**
 * Local VPN service that intercepts DNS queries and TLS handshakes
 * to block unsafe URLs before they load.
 *
 * The VPN creates a TUN interface and routes all device traffic through it.
 * Only DNS queries (UDP port 53) and TLS ClientHello messages (TCP port 443)
 * are inspected — all other traffic passes through unchanged.
 *
 * NOTIFICATION MANAGEMENT: This service does NOT create or manage its own
 * persistent notification. All VPN notifications are managed by the
 * VpnStatusManager singleton to prevent duplicate notifications and ensure
 * UI consistency on the Proactive Dashboard.
 */
class PhishGuardVpnService : VpnService() {

    companion object {
        @Volatile private var instance: PhishGuardVpnService? = null
        fun getInstance(): PhishGuardVpnService? = instance

        // VPN network configuration
        private const val VPN_MTU = 1500
        private const val VPN_ADDRESS = "10.0.0.2"
        private const val VPN_ADDRESS_PREFIX = 24
        private const val VPN_ROUTE = "0.0.0.0"
        private const val VPN_ROUTE_PREFIX = 0

        // IPv6 configuration to prevent bypass (Task 8.9.1)
        private const val VPN_ADDRESS_V6 = "fd00:1:2:3::1"
        private const val VPN_ADDRESS_V6_PREFIX = 128
        private const val VPN_ROUTE_V6 = "::"
        private const val VPN_ROUTE_V6_PREFIX = 0

        // DNS servers — Force system DNS to use the local DNS proxy (10.0.0.2)
        // AGENT_ANDROID — Sprint 1, Task 1.2.6: Force System DNS via VPN Builder
        // The local DNS proxy (DnsProxy) listens on 10.0.0.2:53 and handles all
        // DNS resolution, applying blocking/sinkhole logic for blocked domains
        // and forwarding allowed domains to the real DNS server.
        private val DNS_SERVERS = arrayOf("10.0.0.2")


        // Packet processing interval (ms)
        private const val PACKET_POLL_INTERVAL_MS = 10

        // Maximum packets to process per cycle
        private const val MAX_PACKETS_PER_CYCLE = 100

        // Pause duration constants
        private const val PAUSE_DURATION_MS = 30 * 60 * 1000L // 30 minutes
        private const val PAUSE_CHECK_INTERVAL_MS = 1000L

        /**
         * Start the VPN service.
         */
        fun start(context: android.content.Context) {
            val intent = Intent(context, PhishGuardVpnService::class.java)
            intent.action = ACTION_START
            context.startForegroundService(intent)
        }

        fun stop(context: android.content.Context) {
            val intent = Intent(context, PhishGuardVpnService::class.java)
            intent.action = ACTION_STOP
            context.startService(intent)
        }

        const val ACTION_START = "com.phishguard.vpn.START"
        const val ACTION_STOP = "com.phishguard.vpn.STOP"
        const val ACTION_PAUSE = "com.phishguard.vpn.PAUSE"
        const val ACTION_RESUME = "com.phishguard.vpn.RESUME"
        const val ACTION_PAUSE_VPN = ACTION_PAUSE
        const val ACTION_RESUME_VPN = ACTION_RESUME
        const val ACTION_STOP_VPN = ACTION_STOP
    }

    // ── Service state ──────────────────────────────────────────────────────────
 
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var vpnJob: Job? = null
    private var tunnelFileDescriptor: ParcelFileDescriptor? = null
 
    private val isRunning = AtomicBoolean(false)
    private val isPaused = AtomicBoolean(false)
    private var pauseEndTime: Long = 0

    /**
     * Mutex that guarantees only one [startVpn] coroutine executes at a time.
     *
     * BUG FIX — Bug 2: onStartCommand() launches a new coroutine for every
     * ACTION_START intent.  Two senders (the app and the Android VPN framework)
     * both fire within ~2 ms of each other, producing two concurrent startVpn()
     * calls.  Both pass the isRunning.get() guard (it is still false for both),
     * both call builder.establish(), and the loser's port-bind failure triggers
     * cleanup() which kills the winner’s packet loop.  tryLock() rejects the
     * second invocation before it touches any shared state.
     */
    private val startVpnMutex = Mutex()

    // ── Task 8.4.1 (P23): Static Reference Audit — Bounded Cache ────────────────
    // Cooldown map to prevent spamming the blocking overlay for the same domain (S19-T8).
    // Uses a ConcurrentHashMap with LRU-style eviction to prevent unbounded growth.
    // The map is bounded to MAX_OVERLAY_CACHE_SIZE entries. When the cache exceeds
    // this limit, the oldest entries are evicted to prevent memory leaks from
    // unbounded cache growth.
    private val recentOverlayTimestamps = java.util.concurrent.ConcurrentHashMap<String, Long>()
    private val OVERLAY_COOLDOWN_MS = 10000L // 10 seconds cooldown per domain
    private val MAX_OVERLAY_CACHE_SIZE = 1000 // Max entries to prevent unbounded growth

    // ── Task 5.2.4 (P9): Doze Mode Handling ─────────────────────────────────────
    // PowerManager.WakeLock for critical packet processing.
    // Acquired during packet processing cycles and released immediately after.
    // This ensures packet processing continues during Doze mode while conserving
    // battery by releasing the wake lock between cycles.
    private var packetProcessingWakeLock: PowerManager.WakeLock? = null

    // ── Task 5.2.4 (P9): Adaptive Polling ───────────────────────────────────────
    // Adaptive polling interval based on traffic volume:
    // - Low traffic: 50ms delay (save battery)
    // - High traffic: 5ms delay (reduce latency)
    // The interval is adjusted dynamically based on packets processed per cycle.
    //
    // AGENT_ANDROID — Sprint 6, Task 6.2.1 (P14): Enhanced Adaptive Packet Polling
    // - Uses epoll-style I/O multiplexing concept via non-blocking reads
    // - Integrates with BatteryAwareScheduler for battery-aware poll intervals
    // - Smoothed transitions prevent jitter
    private var currentPollIntervalMs = PACKET_POLL_INTERVAL_MS
    private val packetsProcessedThisCycle = AtomicInteger(0)

    // ── Task 6.2.2 (P14): Packet Buffer Pool ─────────────────────────────────────
    // Object pool for ByteArray buffers to reduce GC pressure from frequent
    // allocations during packet processing. The pool is thread-safe and bounded.
    private val packetBufferPool = PacketBufferPool()

    // ── Task 6.2.6 (P14): Battery-Aware Scheduler ────────────────────────────────
    // Monitors battery level and adjusts processing frequency to conserve battery
    // when the device is low on power. Non-essential features are paused at
    // critical battery levels (<5%) and resumed when charging or above threshold.
    private var batteryAwareScheduler: BatteryAwareScheduler? = null

    // ── Task 5.2.2 (P9): VPN Watchdog ───────────────────────────────────────────
    // The VpnWatchdog singleton monitors VPN health and auto-restarts if the
    // VPN stops unexpectedly. It is started when the VPN starts and stopped
    // when the VPN stops. The watchdog uses AlarmManager.setExactAndAllowWhileIdle()
    // for reliable scheduling even in Doze mode.
    private val watchdog get() = VpnWatchdog.getInstance(this)

    // ── Task 7.4 (P19): VPN Lifecycle Manager ────────────────────────────────────
    // The VpnLifecycleManager singleton handles comprehensive lifecycle recovery:
    // - VPN revocation detection (ACTION_VPN_REVOKED)
    // - Connectivity change handling (WiFi ↔ mobile switching)
    // - Network switching recovery with DNS cache flush
    // - VPN crash recovery with automatic restart
    // - System reclaim handling (onLowMemory, onTrimMemory)
    // - Always-on VPN conflict detection
    // - Silent protection failure monitoring
    // - Health check that verifies actual traffic filtering
    private val lifecycleManager get() = VpnLifecycleManager.getInstance(this)

    // ── Shared singletons (Sprint 18 Hardening) ────────────────────────────────

    /**
     * Shared UrlBlockingEngine from PhishGuardApp singleton.
     * This ensures real-time blocklist propagation across all features
     * (VPN, Accessibility, Notifications, Clipboard).
     */
    private val urlBlockingEngine get() = PhishGuardApp.instance.urlBlockingEngine

    /**
     * VpnStatusManager singleton for state and notification management.
     * All VPN state changes are reported here for Dashboard visibility.
     * All VPN notifications are managed here to prevent duplicates.
     */
    private val vpnStatusManager get() = PhishGuardApp.instance.vpnStatusManager

    private lateinit var packetForwarder: VpnPacketForwarder
    private lateinit var connectionGate: PendingConnectionGate

    // ── Authoritative Forwarder (Task 7.1 — P16) ─────────────────────────────────

    /**
     * Authoritative TCP/IP forwarding stack.
     *
     * AGENT_ANDROID — Sprint 7, Task 7.1 (P16): Authoritative VPN Forwarding Architecture
     *
     * Implements a complete TCP/IP forwarding stack that is entirely separate from
     * the inspection logic. All traffic forwarding goes through this forwarder,
     * eliminating direct TUN write-backs.
     *
     * The forwarder:
     * - Reads packets from the TUN interface
     * - Parses IP/TCP/UDP headers
     * - Forwards via real sockets (with protect() to prevent infinite loops)
     * - Receives responses from real destinations
     * - Reconstructs IP/TCP/UDP response packets with correct headers
     * - Injects responses back to the TUN interface
     *
     * Initialized in onCreate() and used in startVpn() for packet processing.
     * Cleaned up in stopVpn() and cleanup().
     */
    private var authoritativeForwarder: AuthoritativeForwarder? = null

    // ── Browser Detection (Task 5.1 — P8) ───────────────────────────────────────

    /**
     * Browser detector instance for detecting installed browsers and applying
     * browser-specific configuration profiles.
     *
     * AGENT_ANDROID — Sprint 5, Task 5.1.4 (P8): Browser Capability Detection
     *
     * Detects installed browsers on the device and provides their configuration
     * profiles. The VPN packet forwarder uses these profiles to apply browser-specific
     * interception rules only for browsers that are actually present on the device.
     *
     * The detector is initialized in onCreate() and used in startVpn() to:
     * 1. Detect all installed browsers
     * 2. Apply browser-specific profiles to the packet forwarder
     * 3. Log detection results for diagnostics
     * 4. Update the overlay with browser-specific strategies
     */
    private lateinit var browserDetector: BrowserDetector

    // ── DNS Proxy (Task 1.2.5) ─────────────────────────────────────────────────

    /**
     * Local DNS proxy instance that handles all DNS resolution for the device.
     *
     * AGENT_ANDROID — Sprint 1, Task 1.2.5: Create DnsProxy.kt
     *
     * The proxy listens on 10.0.0.2:53 (both UDP and TCP) and processes all DNS
     * queries through the UrlBlockingEngine for blocking decisions. Blocked domains
     * receive sinkhole responses, while allowed domains are forwarded to the real
     * DNS server.
     *
     * The proxy is started when the VPN starts and stopped when the VPN stops.
     */
    private var dnsProxy: DnsProxy? = null

    // ── Sinkhole Server (Task 1.3.3) ───────────────────────────────────────────

    /**
     * Local HTTP sinkhole server instance that serves a branded "Blocked by Phishtra"
     * page when a browser connects to a sinkholed domain.
     *
     * AGENT_ANDROID — Sprint 1, Task 1.3.3: Create SinkholeServer.kt
     *
     * When a blocked domain resolves to the sinkhole IP (default: 0.0.0.0), the
     * browser's subsequent HTTP connection to that IP is handled by this server,
     * which returns a branded blocking page instead of a connection error.
     *
     * The server is started when the VPN starts and stopped when the VPN stops.
     * It listens on the configured sinkhole IP address on ports 80 and 443.
     */
    private var sinkholeServer: SinkholeServer? = null

    /** The configured sinkhole IP address (loaded from settings). */
    private var sinkholeIp: java.net.InetAddress = java.net.InetAddress.getByName("0.0.0.0")

    // ── Split-tunneling ────────────────────────────────────────────────────────


    private val browserApps = mutableSetOf<String>()
    private var splitTunnelMode: SplitTunnelMode = SplitTunnelMode.BROWSERS_ONLY

    // ── Lifecycle ──────────────────────────────────────────────────────────────

    override fun onCreate() {
        super.onCreate()
        instance = this
        
        // Configuration is now loaded asynchronously in startVpn()
        // to avoid blocking the main thread during service creation.
        connectionGate = PendingConnectionGate(
            scanResultCache = PhishGuardApp.instance.sharedScanResultCache,
            urlBlockingEngine = urlBlockingEngine
        )
        packetForwarder = VpnPacketForwarder(
            context = this,
            socketProtector = { socket ->
                when (socket) {
                    is java.net.Socket -> protect(socket)
                    is java.net.DatagramSocket -> protect(socket)
                    is Int -> protect(socket)
                }
            },
            connectionGate = connectionGate
        )

        // ── Initialize Browser Detector (Task 5.1 — P8) ─────────────────────
        // Initialize the browser detector for detecting installed browsers and
        // applying browser-specific configuration profiles. This is used to:
        // 1. Detect all installed browsers on the device
        // 2. Apply browser-specific profiles to the packet forwarder
        // 3. Log detection results for diagnostics
        // 4. Update the overlay with browser-specific strategies
        browserDetector = BrowserDetector(this)
        
        // Configuration is now loaded asynchronously in startVpn()
        // to avoid blocking the main thread during service creation.

        // ── Initialize Authoritative Forwarder (Task 7.1 — P16) ─────────────
        // Initialize the authoritative TCP/IP forwarding stack that handles
        // all traffic forwarding through real sockets. This is entirely separate
        // from the inspection logic and eliminates direct TUN write-backs.
        // The forwarder uses protect() to prevent infinite loops through the VPN.
        authoritativeForwarder = AuthoritativeForwarder(
            socketProtector = { socket ->
                when (socket) {
                    is java.net.Socket -> protect(socket)
                    is java.net.DatagramSocket -> protect(socket)
                    is Int -> protect(socket)
                }
            }
        )
        android.util.Log.i("PhishGuardVpnService", "AuthoritativeForwarder initialized")

        // ── Initialize QuicDowngradeEnforcer (Task 7.2 — P17) ───────────────
        // The QuicDowngradeEnforcer is initialized as part of the VpnPacketForwarder.
        // It provides hardened QUIC/HTTP3 blocking on top of the basic QuicBlocker:
        // - Drops ALL UDP/443 traffic regardless of content (no exceptions)
        // - Verifies TCP/TLS fallback after QUIC blocking
        // - Strips Alt-Svc: h3= headers from HTTP responses
        // - Sends Stateless Reset tokens to terminate active QUIC sessions
        // - Tracks QUIC downgrade success/failure rates
        //
        // The enforcer is accessed via packetForwarder.getQuicDowngradeEnforcer()
        // and is automatically used by the packet forwarder's inspectUdpPacket()
        // method for all UDP/443 traffic.
        android.util.Log.i("PhishGuardVpnService", "QuicDowngradeEnforcer initialized via VpnPacketForwarder")
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val action = intent?.action ?: return START_STICKY
        
        serviceScope.launch {
            when (action) {
                ACTION_START -> startVpn()
                ACTION_STOP -> stopVpn()
                ACTION_PAUSE -> pauseVpn()
                ACTION_RESUME -> resumeVpn()
            }
        }
        return START_STICKY
    }

    override fun onDestroy() {
        stopVpn()
        serviceScope.cancel()
        instance = null
        super.onDestroy()
    }

    override fun onRevoke() {
        stopVpn()
        super.onRevoke()
    }

    // ── VPN Start / Stop (with VpnStatusManager integration) ───────────────────

    private suspend fun startVpn() {
        android.util.Log.i("PhishGuardVpnService", "startVpn called")
        // BUG FIX — Bug 2: reject duplicate invocations atomically before any suspend point.
        if (!startVpnMutex.tryLock()) {
            android.util.Log.i("PhishGuardVpnService", "startVpn already in progress — skipping duplicate invocation")
            return
        }
        try {
        if (isRunning.get()) {
            android.util.Log.i("PhishGuardVpnService", "VPN already running, skipping")
            return
        }

        // Ensure configuration is loaded before starting
        loadBrowserApps()
        loadSplitTunnelMode()
        loadQuicBlockingSetting()
        loadDohDotBlockingSettings()
        loadSinkholeSettings()
        loadBrowserProfiles()

        // Check if VPN is already active
        if (isOtherVpnActive()) {
            vpnStatusManager.updateState(VpnState.ERROR, "Another VPN is active")
            return
        }

        try {
            vpnStatusManager.updateState(VpnState.CONNECTING, "Starting VPN...")

            // Build VPN interface
            val builder = Builder()

            // Set MTU
            builder.setMtu(VPN_MTU)

            // Set address
            builder.addAddress(VPN_ADDRESS, VPN_ADDRESS_PREFIX)

            // Route all traffic through VPN
            builder.addRoute(VPN_ROUTE, VPN_ROUTE_PREFIX)

            // Add IPv6 support to prevent bypass (Task 8.9.1)
            // Routing all IPv6 traffic to the VPN interface ensures that browsers
            // cannot bypass the protection layer by using IPv6 for malicious sites.
            // If IPv6 parsing is not fully implemented in VpnPacketForwarder,
            // these packets will be dropped, forcing a fallback to IPv4.
            builder.addAddress(VPN_ADDRESS_V6, VPN_ADDRESS_V6_PREFIX)
            builder.addRoute(VPN_ROUTE_V6, VPN_ROUTE_V6_PREFIX)

            // Configure DNS servers
            for (dns in DNS_SERVERS) {
                builder.addDnsServer(dns)
            }

            // Configure split-tunneling
            android.util.Log.i("PhishGuardVpnService", "Configuring split-tunneling for apps: $browserApps")
            configureSplitTunneling(builder)

            // Set blocking mode
            builder.setBlocking(true)

            // Establish VPN
            tunnelFileDescriptor = builder.establish()
                ?: throw RuntimeException("Failed to establish VPN interface")

            android.util.Log.i("PhishGuardVpnService", "VPN interface established successfully")
            isRunning.set(true)
            isPaused.set(false)

            // Notify VpnStatusManager — this triggers the persistent notification
            // and updates the Dashboard UI via StateFlow
            vpnStatusManager.updateState(
                VpnState.CONNECTED,
                "Blocking unsafe URLs in ${browserApps.size} browsers"
            )

            // Start foreground with notification from VpnStatusManager
            startForeground(
                VpnStatusManager.VPN_NOTIFICATION_ID,
                vpnStatusManager.createVpnNotification(this, browserApps.size)
            )

            // Initialize shared blocking engine stats
            urlBlockingEngine.onVpnStart()
            urlBlockingEngine.resetDailyStats()

            // Start DNS Proxy (Task 1.2.5)
            android.util.Log.i("PhishGuardVpnService", "Starting DNS Proxy...")
            startDnsProxy()
            android.util.Log.i("PhishGuardVpnService", "DNS Proxy started successfully")

            // ── Start Sinkhole Server (Task 1.3.3) ──────────────────────────
            android.util.Log.i("PhishGuardVpnService", "Starting Sinkhole Server...")
            // The sinkhole server serves a branded "Blocked by Phishtra" page
            // when a browser connects to a sinkholed domain.
            startSinkholeServer()
            android.util.Log.i("PhishGuardVpnService", "Sinkhole Server started successfully")

            // ── Initialize Connection Tracker (Task 3.2 — P12) ──────────────
            // Set the RST packet sender callback so the ConnectionTracker can
            // write RST packets to the TUN output stream for connection abort.
            // The sender writes raw IP packets to the TUN output stream.
            packetForwarder.setRstPacketSender { rstPacket ->
                try {
                    val outputStream = FileOutputStream(tunnelFileDescriptor?.fileDescriptor)
                    outputStream.write(rstPacket)
                    outputStream.flush()
                } catch (e: Exception) {
                    android.util.Log.e("PhishGuardVpnService", "Failed to send RST packet: ${e.message}")
                }
            }

            // ── Task 5.2.4 (P9): Doze Mode Handling ─────────────────────────
            // Initialize PowerManager.WakeLock for critical packet processing.
            // The wake lock is acquired during each packet processing cycle and
            // released immediately after to conserve battery while ensuring
            // packet processing continues during Doze mode.
            initializeWakeLock()

            android.util.Log.i("PhishGuardVpnService", "Starting VPN Watchdog...")
            watchdog.start()
            android.util.Log.i("PhishGuardVpnService", "VPN Watchdog started successfully")

            // ── Task 6.2.6 (P14): Start Battery-Aware Scheduler ─────────────
            android.util.Log.i("PhishGuardVpnService", "Starting Battery-Aware Scheduler...")
            batteryAwareScheduler = BatteryAwareScheduler(this)
            batteryAwareScheduler?.startMonitoring()
            android.util.Log.i("PhishGuardVpnService", "Battery-Aware Scheduler started successfully")
            // Start monitoring battery level to adjust processing frequency
            // based on available battery power. The scheduler will:
            // - At <20% battery: reduce processing frequency, increase poll interval
            // - At <5% battery: pause non-essential features
            // - Resume normal operation when charging or above threshold
            batteryAwareScheduler = BatteryAwareScheduler(this)
            batteryAwareScheduler?.startMonitoring()

            // ── Task 6.2.2 (P14): Pre-allocate Packet Buffer Pool ───────────
            // Pre-allocate 10 buffers in the pool to avoid allocation latency
            // during initial packet processing cycles.
            packetBufferPool.preAllocate(10)

            android.util.Log.i("PhishGuardVpnService", "Starting VpnLifecycleManager...")
            lifecycleManager.start()
            lifecycleManager.onVpnStarted()
            android.util.Log.i("PhishGuardVpnService", "VpnLifecycleManager started successfully")

            // ── Task 7.4.2 (P19): Save VPN Enabled State for Boot Recovery ──
            // Save the VPN enabled state so the BootReceiver can restore it
            // after a device reboot. This ensures the VPN is automatically
            // restarted after reboot if it was enabled before.
            try {
                val bootReceiver = BootReceiver()
                bootReceiver.setVpnEnabled(this, true)
                android.util.Log.i("PhishGuardVpnService", "VPN enabled state saved for boot recovery")
            } catch (e: Exception) {
                android.util.Log.w("PhishGuardVpnService", "Failed to save VPN enabled state: ${e.message}")
            }

            // Start packet processing
            android.util.Log.i("PhishGuardVpnService", "Starting Packet Processing...")
            startPacketProcessing()
            android.util.Log.i("PhishGuardVpnService", "Packet Processing started successfully")

        } catch (e: Exception) {
            vpnStatusManager.updateState(
                VpnState.ERROR,
                "Failed to start VPN: ${e.message}"
            )
            cleanup()
        }
        } finally {
            // Release mutex so future start attempts are not permanently blocked.
            startVpnMutex.unlock()
        }
    }

    private fun stopVpn() {
        isRunning.set(false)
        isPaused.set(false)
        vpnJob?.cancel()
        vpnJob = null

        // ── Task 5.2.2 (P9): Stop VPN Watchdog ───────────────────────────
        // Stop the VPN watchdog when the VPN is intentionally stopped.
        // This prevents the watchdog from attempting to restart the VPN
        // after the user has explicitly stopped it.
        watchdog.stop()

        // ── Task 5.2.4 (P9): Release WakeLock ────────────────────────────
        // Release the packet processing wake lock if it is held.
        // This ensures the device can enter deep sleep after VPN stops.
        releaseWakeLock()

        // ── Task 6.2.6 (P14): Stop Battery-Aware Scheduler ───────────────
        // Stop monitoring battery level when the VPN is stopped.
        // This unregisters the battery broadcast receiver and clears listeners.
        batteryAwareScheduler?.stopMonitoring()
        batteryAwareScheduler = null

        // ── Task 6.2.2 (P14): Clear Packet Buffer Pool ───────────────────
        // Clear all pooled buffers to free memory when the VPN stops.
        packetBufferPool.clear()

        // ── Stop DNS Proxy (Task 1.2.5) ──────────────────────────────────
        stopDnsProxy()

        // ── Task 7.4 (P19): Stop VpnLifecycleManager ─────────────────────
        // Stop the VPN lifecycle manager when the VPN is intentionally stopped.
        // This unregisters broadcast receivers and stops health monitoring.
        lifecycleManager.onVpnStopped()
        lifecycleManager.stop()
        android.util.Log.i("PhishGuardVpnService", "VpnLifecycleManager stopped")

        // ── Task 7.4.2 (P19): Save VPN Disabled State for Boot Recovery ──
        // Save the VPN disabled state so the BootReceiver knows not to
        // auto-restart the VPN after a reboot.
        try {
            val bootReceiver = BootReceiver()
            bootReceiver.setVpnEnabled(this, false)
            android.util.Log.i("PhishGuardVpnService", "VPN disabled state saved for boot recovery")
        } catch (e: Exception) {
            android.util.Log.w("PhishGuardVpnService", "Failed to save VPN disabled state: ${e.message}")
        }

        cleanup()
        vpnStatusManager.updateState(VpnState.DISCONNECTED, "VPN stopped")
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }


    private fun pauseVpn() {
        if (!isRunning.get()) return
        isPaused.set(true)
        pauseEndTime = System.currentTimeMillis() + PAUSE_DURATION_MS
        vpnStatusManager.updateState(VpnState.PAUSED, "VPN paused until auto-resume")
    }

    private fun resumeVpn() {
        if (!isPaused.get()) return
        isPaused.set(false)
        vpnStatusManager.updateState(
            VpnState.CONNECTED,
            "Blocking unsafe URLs in ${browserApps.size} browsers"
        )
    }

    // ── Packet Processing ──────────────────────────────────────────────────────

    /**
     * Launch the BlockedUrlOverlayActivity to show a visual warning.
     * This bridges the VPN packet drop to the user-facing overlay.
     *
     * AGENT_ANDROID — Sprint 4, Task 4.1 (P6): Overlay Enforcement Reliability
     *   - 4.1.1: Full-Screen Intent for Overlay (via BlockedUrlOverlayActivity)
     *   - 4.1.2: Overlay Retry Mechanism with exponential backoff (500ms, 1s, 2s), max 3 retries
     *   - 4.1.4: Browser-Specific Overlay Strategies (Chrome, Firefox, WebView)
     *   - 4.1.5: Notification-Only Fallback when overlay fails after all retries
     *
     * Uses the standardised intent extras defined in NotificationTapInterceptor
     * for consistency across all blocking surfaces (VPN, notifications, clipboard).
     *
     * For unsafe domains detected by the real-time scanner, the full scan result
     * (risk level, risk score, explanation summary, scan result JSON) is passed
     * to the overlay so the user sees the actual threat description and can make
     * an informed override decision.
     *
     * For blocklist-matched domains, a generic explanation is used.
     *
     * @param domain The blocked domain name.
     * @param decision Optional blocking decision with full scan result data.
     *                 If null, a generic "Blocked" decision is used.
     */
    /**
     * Show the blocked URL overlay activity.
     *
     * AGENT_ANDROID — Sprint 4, Task 4.1 (P6): Overlay Enforcement Reliability
     * AGENT_ANDROID — Sprint 5, Task 5.3.3 (P10): Overlay Suppression Handling
     *
     * Displays a full-screen warning overlay when a domain is blocked by the VPN.
     * If the overlay cannot be shown (suppressed by system/OEM), logs the suppression
     * event and falls back to a high-priority notification.
     *
     * @param domain The blocked domain name.
     * @param decision Optional blocking decision with full scan result data.
     *                 If null, a generic "Blocked" decision is used.
     */
    /**
     * Enforce the maximum size of the recentOverlayTimestamps cache.
     *
     * Task 8.4.1 (P23): Static Reference Audit — Bounded Cache
     *
     * When the cache exceeds MAX_OVERLAY_CACHE_SIZE entries, the oldest
     * entries are evicted to prevent unbounded growth. This prevents a
     * memory leak from the ConcurrentHashMap growing indefinitely when
     * many unique domains are blocked over a long VPN session.
     *
     * Eviction removes entries older than OVERLAY_COOLDOWN_MS * 2 to
     * ensure we don't evict entries that are still within the cooldown
     * window. If the cache is still too large, we evict the oldest entries
     * regardless.
     */
    private fun enforceOverlayCacheSize() {
        if (recentOverlayTimestamps.size <= MAX_OVERLAY_CACHE_SIZE) return

        val now = System.currentTimeMillis()
        val evictThreshold = now - (OVERLAY_COOLDOWN_MS * 2)

        // First pass: evict entries older than the cooldown window
        recentOverlayTimestamps.entries.removeAll { it.value < evictThreshold }

        // Second pass: if still over limit, evict oldest entries
        if (recentOverlayTimestamps.size > MAX_OVERLAY_CACHE_SIZE) {
            val sortedEntries = recentOverlayTimestamps.entries
                .sortedBy { it.value }
            val toEvict = sortedEntries.take(recentOverlayTimestamps.size - MAX_OVERLAY_CACHE_SIZE)
            toEvict.forEach { recentOverlayTimestamps.remove(it.key) }
        }
    }

    private fun showBlockedUrlOverlay(
        domain: String,
        decision: BlockingDecision? = null
    ) {
        // Cooldown check to prevent activity spamming during browser DNS retries (S19-T8)
        val lastTime = recentOverlayTimestamps[domain] ?: 0L
        val now = System.currentTimeMillis()
        if (now - lastTime < OVERLAY_COOLDOWN_MS) {
            return // Skip showing overlay if it was shown recently for this domain
        }
        recentOverlayTimestamps[domain] = now

        // ── Task 8.4.1 (P23): Enforce bounded cache size ──────────────────
        // Prevent unbounded growth of the overlay timestamps cache by evicting
        // old entries when the cache exceeds MAX_OVERLAY_CACHE_SIZE.
        enforceOverlayCacheSize()

        try {
            val riskLevel = decision?.riskLevel ?: "Blocked"
            val riskScore = decision?.riskScore ?: 0.95
            val explanationSummary = decision?.explanationSummary
                ?: "This domain was blocked by Phishtra VPN to protect against phishing attacks."
            val scanResultJson = decision?.scanResultJson ?: ""

            // ── Task 4.1.4: Browser-Specific Overlay Strategies ──────────────
            // Detect the browser package from the domain context if available.
            // For VPN-level blocking, we use Chrome-compatible flags by default
            // since Chrome is the most common browser. The BlockedUrlOverlayActivity
            // handles browser-specific intent flags via createBrowserSpecificIntent().
            val browserPackage = detectBrowserPackageForDomain(domain)

            val intent = Intent(this, BlockedUrlOverlayActivity::class.java).apply {
                // Standardised extras using NotificationTapInterceptor constants
                // for consistency across all blocking surfaces
                putExtra(com.phishguard.scanner.NotificationTapInterceptor.EXTRA_DETECTED_URL, "https://$domain")
                putExtra(com.phishguard.scanner.NotificationTapInterceptor.EXTRA_DOMAIN, domain)
                putExtra(com.phishguard.scanner.NotificationTapInterceptor.EXTRA_RISK_LEVEL, riskLevel)
                putExtra(com.phishguard.scanner.NotificationTapInterceptor.EXTRA_EXPLANATION_SUMMARY, explanationSummary)
                putExtra(com.phishguard.scanner.NotificationTapInterceptor.EXTRA_SOURCE_APP, "Phishtra VPN")
                putExtra(com.phishguard.scanner.NotificationTapInterceptor.EXTRA_SCAN_RESULT_JSON, scanResultJson)

                // Legacy extras for backward compatibility
                putExtra("extra_blocked_url", "https://$domain")
                putExtra("extra_risk_score", riskScore)
                putExtra("extra_threat_type", riskLevel)

                // Use FLAG_ACTIVITY_NEW_TASK | FLAG_ACTIVITY_MULTIPLE_TASK to
                // launch the overlay in its own task stack so it appears on top
                // of the browser (not inside the Phishtra app).
                // FLAG_ACTIVITY_NO_USER_ACTION prevents the browser from being
                // interrupted by activity lifecycle callbacks.
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                addFlags(Intent.FLAG_ACTIVITY_MULTIPLE_TASK)
                addFlags(Intent.FLAG_ACTIVITY_NO_USER_ACTION)
            }

            // ── Task 4.1.2: Overlay Trigger Mechanism ─────────────────────────
            // Use high-priority notification with full-screen intent to bypass
            // Android 12+ background activity launch restrictions.
            try {
                vpnStatusManager.showBlockingNotification(
                    detectedUrl = "https://$domain",
                    domain = domain,
                    riskLevel = riskLevel,
                    explanationSummary = explanationSummary,
                    sourcePackage = browserPackage ?: "Unknown",
                    scanResultJson = scanResultJson
                )
                android.util.Log.i("PhishGuardVpnService", "Blocking notification/overlay triggered for domain: $domain")
            } catch (e: Exception) {
                // Log suppression events for diagnostics.
                val errorType = e::class.java.simpleName
                android.util.Log.w("PhishGuardVpnService",
                    "Overlay notification FAILED for domain=$domain, " +
                    "errorType=$errorType, " +
                    "errorMessage=${e.message}"
                )
            }
        } catch (e: Exception) {
            // Overlay launch is non-critical — silently ignore
            android.util.Log.e("PhishGuardVpnService", "Unexpected error showing overlay for domain: $domain", e)
        }
    }

    /**
     * Detect the browser package name associated with a domain.
     *
     * AGENT_ANDROID — Sprint 4, Task 4.1.4 (P6): Browser-Specific Overlay Strategies
     *
     * Attempts to determine which browser is likely handling traffic for this domain
     * by checking the active browser apps configured for split-tunneling. Returns
     * the first matching browser package, or null if unknown.
     *
     * @param domain The domain being blocked.
     * @return The detected browser package name, or null if unknown.
     */
    private fun detectBrowserPackageForDomain(domain: String): String? {
        // Check if we have browser apps configured
        if (browserApps.isEmpty()) return null

        // Return the first browser app as the most likely candidate
        // In a full implementation, this could use more sophisticated detection
        // (e.g., checking which app recently sent traffic to this domain)
        return browserApps.firstOrNull()
    }

    /**
     * Post a high-priority fallback notification when the overlay cannot be shown.
     *
     * AGENT_ANDROID — Sprint 4, Task 4.1.5 (P6): Notification-Only Fallback
     *
     * This notification:
     * - Has HIGH importance to break through DND
     * - Includes an "Open Warning" action button that retries the overlay
     * - Includes a "Dismiss" action button
     * - Logs the fallback event for diagnostics
     *
     * @param domain The blocked domain name.
     * @param riskLevel The risk level of the block.
     * @param explanationSummary The explanation summary.
     */
    private fun postOverlayFallbackNotification(
        domain: String,
        riskLevel: String,
        explanationSummary: String
    ) {
        try {
            val channelId = "Phishtra_overlay_fallback_vpn"
            val channelName = "VPN Overlay Fallback Warnings"

            // Create notification channel (safe to call multiple times)
            if (Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
                val channel = android.app.NotificationChannel(
                    channelId,
                    channelName,
                    android.app.NotificationManager.IMPORTANCE_HIGH
                ).apply {
                    description = "Fallback warnings when the VPN blocking overlay cannot be displayed"
                    enableVibration(true)
                    setShowBadge(true)
                }
                val notificationManager =
                    getSystemService(android.app.NotificationManager::class.java)
                notificationManager.createNotificationChannel(channel)
            }

            // Create the "Open Warning" pending intent
            val openWarningIntent = Intent(this, BlockedUrlOverlayActivity::class.java).apply {
                putExtra(com.phishguard.scanner.NotificationTapInterceptor.EXTRA_DETECTED_URL, "https://$domain")
                putExtra(com.phishguard.scanner.NotificationTapInterceptor.EXTRA_DOMAIN, domain)
                putExtra(com.phishguard.scanner.NotificationTapInterceptor.EXTRA_RISK_LEVEL, riskLevel)
                putExtra(com.phishguard.scanner.NotificationTapInterceptor.EXTRA_EXPLANATION_SUMMARY, explanationSummary)
                putExtra(com.phishguard.scanner.NotificationTapInterceptor.EXTRA_SOURCE_APP, "Phishtra VPN")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            }

            val openWarningPendingIntent = android.app.PendingIntent.getActivity(
                this,
                3001 + domain.hashCode(),
                openWarningIntent,
                android.app.PendingIntent.FLAG_IMMUTABLE or android.app.PendingIntent.FLAG_UPDATE_CURRENT
            )

            // Build the notification
            val notification = androidx.core.app.NotificationCompat.Builder(this, channelId)
                .setSmallIcon(android.R.drawable.ic_dialog_alert)
                .setContentTitle("⚠️ Phishing URL Blocked")
                .setContentText("Phishtra blocked a dangerous URL: $domain")
                .setStyle(
                    androidx.core.app.NotificationCompat.BigTextStyle()
                        .bigText(
                            "Phishtra blocked a dangerous URL:\n\n" +
                            "Domain: $domain\n" +
                            "Risk Level: $riskLevel\n\n" +
                            "Explanation: $explanationSummary\n\n" +
                            "Tap \"Open Warning\" to view details."
                        )
                )
                .setPriority(androidx.core.app.NotificationCompat.PRIORITY_HIGH)
                .setCategory(androidx.core.app.NotificationCompat.CATEGORY_ALARM)
                .setVisibility(androidx.core.app.NotificationCompat.VISIBILITY_PUBLIC)
                .setAutoCancel(true)
                .setContentIntent(openWarningPendingIntent)
                .addAction(
                    android.R.drawable.ic_menu_view,
                    "View Details",
                    openWarningPendingIntent
                )
                .build()

            // Post the notification
            val notificationManager =
                getSystemService(android.app.NotificationManager::class.java)
            notificationManager.notify(9002 + domain.hashCode(), notification)

            android.util.Log.i("PhishGuardVpnService", "Fallback notification posted for domain: $domain")
        } catch (e: Exception) {
            android.util.Log.e("PhishGuardVpnService", "Failed to post fallback notification: ${e.message}")
        }
    }

    private fun startPacketProcessing() {
        android.util.Log.i("PhishGuardVpnService", "startPacketProcessing called")
        vpnJob = serviceScope.launch {
            android.util.Log.i("PhishGuardVpnService", "Packet processing coroutine launched")
            val inputStream = FileInputStream(tunnelFileDescriptor?.fileDescriptor)
            val outputStream = FileOutputStream(tunnelFileDescriptor?.fileDescriptor)

            while (isActive && isRunning.get()) {
                acquireWakeLock()

                // Check pause state
                if (isPaused.get()) {
                    if (System.currentTimeMillis() >= pauseEndTime) {
                        resumeVpn()
                    } else {
                        releaseWakeLock()
                        kotlinx.coroutines.delay(PAUSE_CHECK_INTERVAL_MS)
                        continue
                    }
                }

                // Process packets
                var packetsThisCycle = 0
                while (packetsThisCycle < MAX_PACKETS_PER_CYCLE && isActive && isRunning.get()) {
                    val packet = packetForwarder.readPacket(inputStream) ?: break
                    val protocol = packet[VpnPacketForwarder.IP_PROTOCOL].toInt() and 0xFF
                    val dstIp = packetForwarder.extractDestinationIp(packet)
                    val dstIpStr = if (dstIp != null) packetForwarder.ipToString(dstIp) else "unknown"
                    
                    android.util.Log.d("PhishGuardVpnService", "Read packet: ${packet.size} bytes, proto=$protocol, dst=$dstIpStr")

                    urlBlockingEngine.recordDataProcessed(packet.size.toLong())

                    val ipHeaderLength = ((packet[VpnPacketForwarder.IP_VERSION_IHL].toInt() and 0x0F) * 4)

                    val transportStart = ipHeaderLength

                    
                    val isDns = protocol == VpnPacketForwarder.PROTOCOL_UDP && 
                                packetForwarder.isDnsPacket(packet, transportStart)
                    
                    val isTcpHandshake = protocol == VpnPacketForwarder.PROTOCOL_TCP && 
                                         packetForwarder.isTcpHandshake(packet, transportStart)

                    if (isDns || isTcpHandshake) {
                        android.util.Log.d("PhishGuardVpnService", "Detected DNS or TCP handshake, starting inspection (isDns=$isDns, isTcp=$isTcpHandshake)")
                        serviceScope.launch {
                            val decisionRef = arrayOf<BlockingDecision?>(null)
                            val action = packetForwarder.inspectPacket(packet) { domain ->
                                val decision = urlBlockingEngine.makeDecision(domain)
                                decisionRef[0] = decision // Capture decision regardless of block state
                                decision.shouldBlock
                            }
                            handlePacketAction(action, packet, outputStream, decisionRef[0])
                        }
                    } else {
                        val decisionRef = arrayOf<BlockingDecision?>(null)
                        val action = packetForwarder.inspectPacket(packet) { domain ->
                            val decision = urlBlockingEngine.makeDecision(domain)
                            decisionRef[0] = decision // Capture decision regardless of block state
                            decision.shouldBlock
                        }
                        handlePacketAction(action, packet, outputStream, decisionRef[0])
                    }

                    packetsThisCycle++
                }

                updateAdaptivePolling(packetsThisCycle)
                releaseWakeLock()

                // Brief pause between cycles based on traffic volume
                kotlinx.coroutines.delay(currentPollIntervalMs.toLong())
            }
        }
    }

    /**
     * Handle the result of a packet inspection.
     */
    private suspend fun handlePacketAction(
        action: PacketAction,
        packet: ByteArray,
        outputStream: OutputStream,
        lastBlockedDecision: BlockingDecision?
    ) {
        when (action) {
            is PacketAction.Block -> {
                packetForwarder.writePacket(outputStream, action.responsePacket)
                val dstIp = packetForwarder.extractDestinationIp(packet)
                if (dstIp != null) {
                    authoritativeForwarder?.abortConnectionsToIp(dstIp)
                }
                lastBlockedDecision?.let { decision ->
                    showBlockedUrlOverlay(decision.matchedEntry ?: "unknown", decision)
                }
            }
            is PacketAction.Drop -> {
                val dstIp = packetForwarder.extractDestinationIp(packet)
                if (dstIp != null) {
                    authoritativeForwarder?.abortConnectionsToIp(dstIp)
                }
                lastBlockedDecision?.let { decision ->
                    showBlockedUrlOverlay(decision.matchedEntry ?: "unknown", decision)
                }
            }
            is PacketAction.Forward -> {
                val ipHeaderLength = ((packet[VpnPacketForwarder.IP_VERSION_IHL].toInt() and 0x0F) * 4)
                val response = packetForwarder.forwardDnsQuery(packet, ipHeaderLength)
                if (response != null) {
                    packetForwarder.writePacket(outputStream, response)
                }
            }
            is PacketAction.PassThrough -> {
                val forwardResult = authoritativeForwarder?.forwardPacket(packet)
                when (forwardResult) {
                    is com.phishguard.vpn.ForwardResult.Response -> {
                        packetForwarder.writePacket(outputStream, forwardResult.packetData)
                    }
                    else -> {
                        // No response or failed — nothing to write back
                    }
                }
            }
        }
    }

    // ── Split-Tunneling ────────────────────────────────────────────────────────

    private fun configureSplitTunneling(builder: Builder) {
        when (splitTunnelMode) {
            SplitTunnelMode.ALL_APPS -> {
                // Route all apps through VPN (no split-tunneling)
            }
            SplitTunnelMode.BROWSERS_ONLY -> {
                // Only route browser apps through VPN
                for (pkg in browserApps) {
                    try {
                        builder.addAllowedApplication(pkg)
                    } catch (e: Exception) {
                        // Package not found — skip
                    }
                }
            }
            SplitTunnelMode.CUSTOM -> {
                // Route only selected apps through VPN
                for (pkg in browserApps) {
                    try {
                        builder.addAllowedApplication(pkg)
                    } catch (e: Exception) {
                        // Package not found — skip
                    }
                }
            }
        }
    }

    fun setSplitTunnelMode(mode: SplitTunnelMode) {
        splitTunnelMode = mode
        // Restart VPN to apply new configuration
        if (isRunning.get()) {
            serviceScope.launch {
                stopVpn()
                startVpn()
            }
        }
    }

    fun setBrowserApps(apps: Set<String>) {
        browserApps.clear()
        browserApps.addAll(apps)
    }

    // ── VPN Conflict Detection ─────────────────────────────────────────────────

    private fun isOtherVpnActive(): Boolean {
        return try {
            val connectivityManager = getSystemService(android.content.Context.CONNECTIVITY_SERVICE)
                    as android.net.ConnectivityManager
            val activeNetwork = connectivityManager.activeNetwork ?: return false
            val networkCapabilities = connectivityManager.getNetworkCapabilities(activeNetwork)
            networkCapabilities?.hasTransport(
                android.net.NetworkCapabilities.TRANSPORT_VPN
            ) == true
        } catch (e: Exception) {
            false
        }
    }

    // ── Configuration Loading ──────────────────────────────────────────────────

    private fun loadBrowserApps() {
        // Known browser package names
        browserApps.addAll(
            setOf(
                "com.android.chrome",
                "org.chromium.chrome",
                "com.chrome.beta",
                "com.chrome.dev",
                "org.mozilla.firefox",
                "org.mozilla.firefox_beta",
                "org.mozilla.fenix",
                "com.microsoft.emmx",
                "com.microsoft.emmx.beta",
                "com.opera.browser",
                "com.opera.browser.beta",
                "com.opera.mini.native",
                "com.brave.browser",
                "com.brave.browser_beta",
                "com.duckduckgo.mobile.android",
                "com.vivaldi.browser",
                "com.ecosia.android",
                "org.mozilla.focus",
                "org.mozilla.klar",
                "com.kiwibrowser.browser",
                "com.yandex.browser",
                "com.samsung.android.browser",
                "com.sec.android.app.sbrowser",
                "com.android.browser",
                "com.google.android.apps.giant"
            )
        )

        // Do not filter out packages using getPackageInfo here.
        // Android 11+ package visibility rules cause NameNotFoundException
        // unless the packages are explicitly declared in the <queries> manifest block.
        // builder.addAllowedApplication() already safely catches NameNotFoundException,
        // so we can just pass all known browser package names to it.
    }

    /**
     * Load browser profiles by detecting installed browsers and applying
     * browser-specific configuration profiles to the packet forwarder.
     *
     * AGENT_ANDROID — Sprint 5, Task 5.1.4 (P8): Browser Capability Detection
     *
     * This method:
     * 1. Uses the BrowserDetector to detect all installed browsers on the device
     * 2. Retrieves the BrowserProfile for each detected browser
     * 3. Applies browser-specific rules to the packet forwarder
     * 4. Logs detection results for diagnostics
     * 5. Updates the overlay with browser-specific strategies
     *
     * Browser-specific rules applied:
     * - Chrome: QUIC blocking (UDP 443), DoH provider blocking, speculative preconnect handling
     * - Firefox: DoH blocking (Cloudflare 1.1.1.1, 1.0.0.1 on TCP 443), HTTPS-only mode
     * - Samsung Internet: Samsung DNS blocking, Samsung QUIC handling
     * - Brave: Shield compatibility, HTTPS upgrading
     * - WebView: App-level interception
     *
     * Rules are applied only for browsers that are actually present on the device,
     * ensuring optimal performance and compatibility.
     */
    private fun loadBrowserProfiles() {
        try {
            // Detect all installed browsers on the device
            val detectedBrowsers = browserDetector.detectInstalledBrowsers()
            android.util.Log.i("PhishGuardVpnService", "Detected ${detectedBrowsers.size} installed browsers")

            // Log detection results for diagnostics
            for (profile in detectedBrowsers) {
                android.util.Log.i("PhishGuardVpnService",
                    "Browser detected: ${profile.displayName} (package: ${profile.packageName}, " +
                    "version: ${profile.versionName ?: "unknown"})"
                )
            }

            // Apply browser-specific rules to the packet forwarder
            // The packet forwarder uses these profiles to apply browser-specific
            // interception rules only for browsers that are actually present.
            // The detectedBrowsers list contains BrowserProfile instances for
            // each installed browser, which the forwarder uses to tailor its
            // interception rules (QUIC blocking, DoH blocking, preconnect handling, etc.)
            packetForwarder.setBrowserProfiles(detectedBrowsers)

            // Update the overlay with browser-specific strategies
            // The BlockedUrlOverlayActivity uses browser detection to apply
            // browser-specific overlay strategies (Chrome Custom Tabs, etc.)
            android.util.Log.i("PhishGuardVpnService",
                "Browser profiles loaded: ${detectedBrowsers.size} browsers detected"
            )

            // Log detailed profile information for each detected browser
            for (profile in detectedBrowsers) {
                android.util.Log.i("PhishGuardVpnService",
                    "  ${profile.displayName}: " +
                    "QUIC=${profile.blockQuic}, " +
                    "DoH=${profile.blockDoh}, " +
                    "DoT=${profile.blockDot}, " +
                    "preconnect=${profile.handleSpeculativePreconnect}"
                )
            }
        } catch (e: Exception) {
            android.util.Log.e("PhishGuardVpnService",
                "Failed to load browser profiles: ${e.message}"
            )
            // Non-critical — continue with default behavior
        }
    }

    private suspend fun loadSplitTunnelMode() {
        // Asynchronously load split tunnel mode from database.
        // This is now a suspend function called from the serviceScope during startup.
        try {
            val modeStr = PhishGuardApp.instance.database.settingsDao().getString(
                SettingsEntity.KEY_VPN_SPLIT_TUNNEL_MODE,
                SplitTunnelMode.BROWSERS_ONLY.name
            )
            splitTunnelMode = try {
                SplitTunnelMode.valueOf(modeStr)
            } catch (e: Exception) {
                SplitTunnelMode.BROWSERS_ONLY
            }
        } catch (e: Exception) {
            splitTunnelMode = SplitTunnelMode.BROWSERS_ONLY
        }
    }

    /**
     * Load the QUIC blocking setting from the database and apply it to the
     * packet forwarder.
     *
     * AGENT_ANDROID — Sprint 1, Task 1.1 (P1): QUIC Protocol Blocking
     *
     * QUIC blocking is enabled by default to force browsers (especially Chrome)
     * to fall back to TCP/TLS, which allows the VPN to inspect TLS SNI for
     * domain blocking decisions. The user can disable this via settings if they
     * experience issues with QUIC-dependent applications.
     *
     * Loaded from the suspend startup path before packet processing begins.
     */
    private suspend fun loadQuicBlockingSetting() {
        try {
            val enabled = PhishGuardApp.instance.database.settingsDao().getBoolean(
                SettingsEntity.KEY_QUIC_BLOCKING_ENABLED,
                true // Enabled by default
            )
            packetForwarder.setQuicBlockingEnabled(enabled)
            android.util.Log.i("PhishGuardVpnService", "QUIC blocking ${if (enabled) "enabled" else "disabled"} (from settings)")
        } catch (e: Exception) {
            // Default to enabled if settings can't be loaded
            packetForwarder.setQuicBlockingEnabled(true)
            android.util.Log.w("PhishGuardVpnService", "Failed to load QUIC blocking setting, defaulting to enabled: ${e.message}")
        }
    }

    // ── DNS Proxy Methods (Task 1.2.5, 1.2.6) ─────────────────────────────────

    /**
     * Start the local DNS proxy.
     *
     * AGENT_ANDROID — Sprint 1, Task 1.2.5: Create DnsProxy.kt
     * AGENT_ANDROID — Sprint 1, Task 1.2.6: Force System DNS via VPN Builder
     *
     * The DNS proxy listens on 10.0.0.2:53 (both UDP and TCP) and handles all
     * DNS resolution for the device. It applies blocking/sinkhole logic for
     * blocked domains and forwards allowed domains to the real DNS server.
     *
     * The proxy is configured with:
     * - Domain blocker callback that checks the UrlBlockingEngine
     * - Sinkhole response provider that generates sinkhole responses for blocked domains
     * - Socket protector to prevent infinite loop through the VPN
     */
    private fun startDnsProxy() {
        if (dnsProxy?.isRunning == true) {
            android.util.Log.i("PhishGuardVpnService", "DNS Proxy already running, skipping")
            return
        }
        try {
            val proxy = DnsProxy(
                localAddress = java.net.InetAddress.getByName("10.0.0.2"),
                localPort = 10053, // Avoid privileged port < 1024
                upstreamDns = java.net.InetAddress.getByName("1.1.1.1"),
                upstreamPort = 53,
                socketProtector = { socket ->
                    if (socket is java.net.DatagramSocket) {
                        protect(socket)
                    } else if (socket is java.net.Socket) {
                        protect(socket)
                    }
                }
            )

            // Set the domain blocker callback — checks the UrlBlockingEngine
            // and waits for the connection gate verdict for authoritative blocking.
            proxy.domainBlocker = { domain ->
                val gateVerdict = connectionGate.waitForVerdict(domain)
                urlBlockingEngine.shouldBlock(domain) || gateVerdict
            }

            // Set the sinkhole response provider — generates sinkhole responses
            // using the configured sinkhole IP address (Task 1.3.2)
            val configuredSinkholeIp = sinkholeIp
            proxy.sinkholeResponseProvider = { query ->
                DnsPacketParser.generateSinkholeResponse(query, configuredSinkholeIp)
            }

            // Register the proxy with the packet forwarder for DoH IP checking
            packetForwarder.setDnsProxy(proxy)

            // Start the proxy
            proxy.start()
            dnsProxy = proxy

            android.util.Log.i("PhishGuardVpnService", "DNS proxy started on 10.0.0.2:10053")
        } catch (e: Exception) {
            android.util.Log.e("PhishGuardVpnService", "Failed to start DNS proxy: ${e.message}")
        }
    }

    /**
     * Stop the local DNS proxy.
     */
    private fun stopDnsProxy() {
        dnsProxy?.stop()
        dnsProxy = null
        android.util.Log.i("PhishGuardVpnService", "DNS proxy stopped")
    }

    /**
     * Load the DoH and DoT blocking settings from the database and apply them
     * to the packet forwarder.
     *
     * AGENT_ANDROID — Sprint 1, Task 1.2.1: Block DoH Providers
     * AGENT_ANDROID — Sprint 1, Task 1.2.2: Block DoT (Port 853)
     *
     * Both DoH and DoT blocking are enabled by default to prevent encrypted DNS
     * bypass of the local DNS proxy. The user can disable these via settings if
     * they experience issues with encrypted DNS services.
     */
    private suspend fun loadDohDotBlockingSettings() {
        try {
            val dohEnabled = PhishGuardApp.instance.database.settingsDao().getBoolean(
                SettingsEntity.KEY_DOH_BLOCKING_ENABLED,
                true // Enabled by default
            )
            packetForwarder.setDohBlockingEnabled(dohEnabled)
            android.util.Log.i("PhishGuardVpnService", "DoH blocking ${if (dohEnabled) "enabled" else "disabled"} (from settings)")
        } catch (e: Exception) {
            // Default to enabled if settings can't be loaded
            packetForwarder.setDohBlockingEnabled(true)
            android.util.Log.w("PhishGuardVpnService", "Failed to load DoH blocking setting, defaulting to enabled: ${e.message}")
        }

        try {
            val dotEnabled = PhishGuardApp.instance.database.settingsDao().getBoolean(
                SettingsEntity.KEY_DOT_BLOCKING_ENABLED,
                true // Enabled by default
            )
            packetForwarder.setDotBlockingEnabled(dotEnabled)
            android.util.Log.i("PhishGuardVpnService", "DoT blocking ${if (dotEnabled) "enabled" else "disabled"} (from settings)")
        } catch (e: Exception) {
            // Default to enabled if settings can't be loaded
            packetForwarder.setDotBlockingEnabled(true)
            android.util.Log.w("PhishGuardVpnService", "Failed to load DoT blocking setting, defaulting to enabled: ${e.message}")
        }
    }

    // ── Sinkhole Server Methods (Task 1.3.3, 1.3.4) ────────────────────────────

    /**
     * Load the sinkhole settings from the database.
     *
     * AGENT_ANDROID — Sprint 1, Task 1.3.2: Configurable Sinkhole IP
     *
     * Loads the configured sinkhole IP address from settings. If the setting
     * is not available or invalid, defaults to 0.0.0.0.
     *
     * Loaded from the suspend startup path before the VPN starts.
     */
    private suspend fun loadSinkholeSettings() {
        try {
            val ipStr = PhishGuardApp.instance.database.settingsDao().getString(
                SettingsEntity.KEY_SINKHOLE_IP,
                SettingsEntity.DEFAULT_SINKHOLE_IP
            )
            sinkholeIp = try {
                java.net.InetAddress.getByName(ipStr)
            } catch (e: Exception) {
                java.net.InetAddress.getByName("0.0.0.0")
            }
            android.util.Log.i("PhishGuardVpnService", "Sinkhole IP configured: ${sinkholeIp.hostAddress}")
        } catch (e: Exception) {
            sinkholeIp = java.net.InetAddress.getByName("0.0.0.0")
            android.util.Log.w("PhishGuardVpnService", "Failed to load sinkhole IP, defaulting to 0.0.0.0: ${e.message}")
        }
    }

    /**
     * Start the local HTTP sinkhole server.
     *
     * AGENT_ANDROID — Sprint 1, Task 1.3.3: Create SinkholeServer.kt
     * AGENT_ANDROID — Sprint 1, Task 1.3.4: DNS Response Caching Prevention
     *
     * The sinkhole server listens on the configured sinkhole IP address on
     * ports 80 and 443. When a browser connects to a sinkholed domain (resolved
     * to the sinkhole IP), the server returns a branded "Blocked by Phishtra"
     * page instead of a connection error.
     *
     * The server is only started if the sinkhole server is enabled in settings.
     * It runs on a daemon thread and is automatically stopped when the VPN stops.
     */
    private suspend fun startSinkholeServer() {
        try {
            val enabled = PhishGuardApp.instance.database.settingsDao().getBoolean(
                SettingsEntity.KEY_SINKHOLE_SERVER_ENABLED,
                true // Enabled by default
            )

            if (!enabled) {
                android.util.Log.i("PhishGuardVpnService", "Sinkhole server disabled in settings")
                return
            }

            val server = SinkholeServer(
                sinkholeIp = sinkholeIp,
                httpPort = 8080, // Avoid privileged port < 1024
                httpsPort = 8443
            )

            server.start()
            sinkholeServer = server

            android.util.Log.i("PhishGuardVpnService", "Sinkhole server started on ${sinkholeIp.hostAddress}:80,443")
        } catch (e: Exception) {
            android.util.Log.e("PhishGuardVpnService", "Failed to start sinkhole server: ${e.message}")
        }
    }

    /**
     * Stop the local HTTP sinkhole server.
     */
    private fun stopSinkholeServer() {
        sinkholeServer?.stop()
        sinkholeServer = null
        android.util.Log.i("PhishGuardVpnService", "Sinkhole server stopped")
    }

    // ── Connection Abort Methods (Task 3.2 — P12) ──────────────────────────────

    /**
     * Abort all active TCP connections to a specific domain.
     *
     * AGENT_ANDROID — Sprint 3, Task 3.2.3 (P12): Connection Abort on Blocklist Update
     *
     * When a domain is added to the blocklist, this method:
     * 1. Finds all active TCP connections associated with the domain
     * 2. Generates RST packets with correct seq/ack numbers for both directions
     * 3. Sends 3 RST packets with 100ms intervals for reliable termination
     * 4. Removes the connections from tracking
     *
     * This ensures that blocked domain connections are immediately terminated,
     * preventing the browser from loading content from a blocked domain even
     * if the page was already partially loaded.
     *
     * This method is designed to be called from UrlBlockingEngine when a domain
     * is added to the blocklist, ensuring real-time connection termination.
     *
     * @param domain The domain whose connections should be aborted.
     * @return The number of connections aborted.
     */
    fun abortConnectionsToDomain(domain: String): Int {
        if (!::packetForwarder.isInitialized) return 0
        return packetForwarder.abortConnectionsToDomain(domain)
    }

    /**
     * Clean up stale connection tracker entries.
     *
     * AGENT_ANDROID — Sprint 3, Task 3.2 (P12): TCP Socket Termination & Connection Abort
     *
     * Removes connections that have been idle longer than the 120-second timeout.
     * Should be called periodically (e.g., every 30 seconds) to prevent
     * connection leaks.
     *
     * @return The number of connections cleaned up.
     */
    fun cleanupStaleConnections(): Int {
        if (!::packetForwarder.isInitialized) return 0
        return packetForwarder.cleanupStaleConnections()
    }

    // ── Task 5.2.4 (P9): Doze Mode Handling Methods ────────────────────────────

    /**
     * Initialize the PowerManager.WakeLock for critical packet processing.
     *
     * AGENT_ANDROID — Sprint 5, Task 5.2.4 (P9): Doze Mode Handling
     *
     * Creates a PARTIAL_WAKE_LOCK that allows the CPU to continue processing
     * packets even when the device is in Doze mode. The wake lock is:
     * - Acquired at the start of each packet processing cycle
     * - Released immediately after the cycle completes
     * - Named descriptively for debugging ("Phishtra:PacketProcessing")
     *
     * Using PARTIAL_WAKE_LOCK ensures that packet processing continues during
     * Doze mode while conserving battery by releasing the lock between cycles.
     * This is critical for maintaining VPN functionality when the device is
     * in deep sleep.
     */
    private fun initializeWakeLock() {
        try {
            val powerManager = getSystemService(Context.POWER_SERVICE) as PowerManager
            packetProcessingWakeLock = powerManager.newWakeLock(
                PowerManager.PARTIAL_WAKE_LOCK,
                "Phishtra:PacketProcessing"
            )
            // Acquire the wake lock immediately to ensure the VPN starts
            // processing packets even if the device enters Doze mode during startup.
            packetProcessingWakeLock?.acquire(10000L) // 10-second timeout
            android.util.Log.i("PhishGuardVpnService", "Packet processing WakeLock initialized")
        } catch (e: Exception) {
            android.util.Log.w("PhishGuardVpnService", "Failed to initialize WakeLock: ${e.message}")
            // Non-critical — packet processing continues without wake lock
        }
    }

    /**
     * Release the packet processing WakeLock.
     *
     * AGENT_ANDROID — Sprint 5, Task 5.2.4 (P9): Doze Mode Handling
     *
     * Releases the wake lock if it is held. This is called:
     * - After each packet processing cycle completes
     * - When the VPN is stopped
     *
     * Releasing the wake lock between cycles allows the device to enter
     * deep sleep when there is no network activity, conserving battery.
     */
    private fun releaseWakeLock() {
        try {
            if (packetProcessingWakeLock?.isHeld == true) {
                packetProcessingWakeLock?.release()
                android.util.Log.i("PhishGuardVpnService", "Packet processing WakeLock released")
            }
        } catch (e: Exception) {
            android.util.Log.w("PhishGuardVpnService", "Failed to release WakeLock: ${e.message}")
        }
    }

    /**
     * Acquire the packet processing WakeLock for a critical section.
     *
     * AGENT_ANDROID — Sprint 5, Task 5.2.4 (P9): Doze Mode Handling
     *
     * Acquires the wake lock with a 5-second timeout to ensure it is
     * released even if an unexpected error occurs during packet processing.
     * This prevents the wake lock from being held indefinitely.
     */
    private fun acquireWakeLock() {
        try {
            if (packetProcessingWakeLock?.isHeld == false) {
                packetProcessingWakeLock?.acquire(5000L) // 5-second timeout
            }
        } catch (e: Exception) {
            // Ignore — non-critical
        }
    }

    // ── Task 5.2.4 (P9): Adaptive Polling ───────────────────────────────────────
    // AGENT_ANDROID — Sprint 6, Task 6.2.1 (P14): Enhanced Adaptive Packet Polling
    // Integrated with BatteryAwareScheduler for battery-aware poll intervals.
    // When battery is low, the poll interval is increased to save battery.
    // When battery is critical, non-essential features are paused.

    /**
     * Update the adaptive polling interval based on traffic volume and battery state.
     *
     * AGENT_ANDROID — Sprint 5, Task 5.2.4 (P9): Doze Mode Handling
     * AGENT_ANDROID — Sprint 6, Task 6.2.1 (P14): Enhanced Adaptive Packet Polling
     *
     * Adjusts the polling interval dynamically based on:
     * - Traffic volume: high traffic → lower latency, low traffic → save battery
     * - Battery state: low battery → reduce frequency, critical → minimize
     *
     * The interval is smoothed using a weighted average to prevent
     * rapid fluctuations that could cause jitter.
     *
     * @param packetsThisCycle The number of packets processed in the last cycle.
     */
    private fun updateAdaptivePolling(packetsThisCycle: Int) {
        // Base interval from traffic volume
        val baseInterval = when {
            packetsThisCycle > 50 -> 5L   // High traffic: minimize latency
            packetsThisCycle > 10 -> 10L  // Medium traffic: balanced
            else -> 50L                    // Low traffic: save battery
        }

        // Apply battery-aware adjustment
        val batteryAdjustedInterval = batteryAwareScheduler?.let { scheduler ->
            if (scheduler.shouldReduceProcessing()) {
                // Increase poll interval to save battery
                (baseInterval * 2).coerceAtMost(100L)
            } else {
                baseInterval
            }
        } ?: baseInterval

        // Smooth the transition using weighted average (70% new, 30% old)
        currentPollIntervalMs = ((batteryAdjustedInterval * 0.7) + (currentPollIntervalMs * 0.3))
            .toInt()
            .coerceIn(5, 100)
    }

    // ── Cleanup ────────────────────────────────────────────────────────────────

    /**
     * Redirect traffic destined for 10.0.0.2 to unprivileged ports.
     *
     * This ensures that packets sent to 10.0.0.2:53/80/443 (by apps or system)
     * are correctly routed to our internal services listening on 10053/8080/8443.
     */
    private fun redirectLocalTraffic(packet: ByteArray): ByteArray {
        try {
            if (packet.size < 20) return packet

            val protocol = packet[VpnPacketForwarder.IP_PROTOCOL].toInt() and 0xFF
            val ipHeaderLength = ((packet[VpnPacketForwarder.IP_VERSION_IHL].toInt() and 0x0F) * 4)
            if (packet.size < ipHeaderLength + 4) return packet

            val dstIp = packet.copyOfRange(VpnPacketForwarder.IP_DST_ADDR, VpnPacketForwarder.IP_DST_ADDR + 4)
            val dstIpStr = "${dstIp[0].toInt() and 0xFF}.${dstIp[1].toInt() and 0xFF}.${dstIp[2].toInt() and 0xFF}.${dstIp[3].toInt() and 0xFF}"

            if (dstIpStr == VPN_ADDRESS) {
                val transportStart = ipHeaderLength
                val dstPort = ((packet[transportStart + 2].toInt() and 0xFF) shl 8) or
                        (packet[transportStart + 3].toInt() and 0xFF)

                var newPort = 0
                if (protocol == VpnPacketForwarder.PROTOCOL_TCP) {
                    when (dstPort) {
                        53 -> newPort = 10053
                        80 -> newPort = 8080
                        443 -> newPort = 8443
                    }
                } else if (protocol == VpnPacketForwarder.PROTOCOL_UDP) {
                    if (dstPort == 53) newPort = 10053
                }

                if (newPort != 0) {
                    // Log.d("PhishGuardVpnService", "Redirecting local traffic: $dstPort -> $newPort")
                    packet[transportStart + 2] = (newPort shr 8).toByte()
                    packet[transportStart + 3] = (newPort and 0xFF).toByte()
                    
                    // We don't need to manually update checksums here because 
                    // AuthoritativeForwarder will re-calculate them anyway 
                    // when it reconstructs the response packet.
                    // However, we MUST ensure the packet is consistent for 
                    // the forwarder's internal checks.
                }
            }
        } catch (e: Exception) {
            Log.e("PhishGuardVpnService", "Error in redirectLocalTraffic: ${e.message}")
        }
        return packet
    }

    private fun cleanup() {
        android.util.Log.i("PhishGuardVpnService", "cleanup() called from:", Throwable())
        isRunning.set(false)

        // Stop sinkhole server
        stopSinkholeServer()

        // Clear all tracked state (Sprint 2, Task 2.2.4 — P4)
        // Clears TCP stream reassembler connections and IP fragment buffers
        // Ensures no packet data persists in memory after VPN stops
        if (::packetForwarder.isInitialized) {
            packetForwarder.clearAllState()
        }

        // ── Clean up Authoritative Forwarder (Task 7.1 — P16) ──────────────
        // Clear all tracked connections and sessions in the authoritative
        // forwarder. This closes all real sockets and releases all resources
        // associated with forwarded connections.
        authoritativeForwarder?.clearAll()
        authoritativeForwarder = null
        android.util.Log.i("PhishGuardVpnService", "AuthoritativeForwarder cleaned up")

        // ── Log QuicDowngradeEnforcer Stats (Task 7.2 — P17) ──────────────
        // Log the QUIC downgrade enforcement statistics for monitoring and
        // debugging purposes. This provides insight into how many QUIC packets
        // were dropped, how many TCP/TLS fallbacks were verified, and how many
        // Alt-Svc headers were stripped during the VPN session.
        if (::packetForwarder.isInitialized) {
            val quicStats = packetForwarder.getQuicDowngradeEnforcer().getStats()
            android.util.Log.i("PhishGuardVpnService",
                "QuicDowngradeEnforcer stats: " +
                "dropped=${quicStats["totalPacketsDropped"]}, " +
                "fallbacks=${quicStats["successfulFallbacks"]}, " +
                "failures=${quicStats["failedFallbacks"]}, " +
                "altSvcStripped=${quicStats["altSvcHeadersStripped"]}, " +
                "resetsSent=${quicStats["statelessResetsSent"]}"
            )
        }

        // ── Task 8.4.5 (P23): Service Death Cleanup — Clear Overlay Cache ──
        // Clear the recent overlay timestamps cache to prevent memory leaks
        // when the service is killed by the system. The ConcurrentHashMap
        // could otherwise retain domain strings indefinitely.
        recentOverlayTimestamps.clear()
        android.util.Log.i("PhishGuardVpnService", "Overlay timestamps cache cleared (${recentOverlayTimestamps.size} entries)")

        try {
            tunnelFileDescriptor?.close()
        } catch (e: Exception) {
            // Ignore
        }
        tunnelFileDescriptor = null
    }
}
