/**
 * PhishGuard VPN service for URL interception and blocking.
 *
 * AGENT_ANDROID — Sprint 17: Local VPN/DNS URL Blocker (S17-T1)
 * AGENT_ANDROID — Sprint 18: Singleton synchronization & VpnStatusManager integration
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

import android.content.Intent
import android.net.VpnService
import android.os.Build
import android.os.ParcelFileDescriptor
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
import java.util.concurrent.atomic.AtomicBoolean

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

        // VPN network configuration
        private const val VPN_MTU = 1500
        private const val VPN_ADDRESS = "10.0.0.2"
        private const val VPN_ADDRESS_PREFIX = 24
        private const val VPN_ROUTE = "0.0.0.0"
        private const val VPN_ROUTE_PREFIX = 0

        // DNS servers
        private val DNS_SERVERS = arrayOf("1.1.1.1", "8.8.8.8")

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

        /**
         * Stop the VPN service.
         */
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

    // ── Split-tunneling ────────────────────────────────────────────────────────

    private val browserApps = mutableSetOf<String>()
    private var splitTunnelMode: SplitTunnelMode = SplitTunnelMode.BROWSERS_ONLY

    // ── Lifecycle ──────────────────────────────────────────────────────────────

    override fun onCreate() {
        super.onCreate()
        packetForwarder = VpnPacketForwarder()
        loadBrowserApps()
        loadSplitTunnelMode()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START -> startVpn()
            ACTION_STOP -> stopVpn()
            ACTION_PAUSE -> pauseVpn()
            ACTION_RESUME -> resumeVpn()
        }
        return START_STICKY
    }

    override fun onDestroy() {
        stopVpn()
        serviceScope.cancel()
        super.onDestroy()
    }

    override fun onRevoke() {
        stopVpn()
        super.onRevoke()
    }

    // ── VPN Start / Stop (with VpnStatusManager integration) ───────────────────

    private fun startVpn() {
        if (isRunning.get()) return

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

            // Configure DNS servers
            for (dns in DNS_SERVERS) {
                builder.addDnsServer(dns)
            }

            // Configure split-tunneling
            configureSplitTunneling(builder)

            // Set blocking mode
            builder.setBlocking(true)

            // Establish VPN
            tunnelFileDescriptor = builder.establish()
                ?: throw RuntimeException("Failed to establish VPN interface")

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

            // Start packet processing
            startPacketProcessing()

        } catch (e: Exception) {
            vpnStatusManager.updateState(
                VpnState.ERROR,
                "Failed to start VPN: ${e.message}"
            )
            cleanup()
        }
    }

    private fun stopVpn() {
        isRunning.set(false)
        isPaused.set(false)
        vpnJob?.cancel()
        vpnJob = null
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
    private fun showBlockedUrlOverlay(
        domain: String,
        decision: BlockingDecision? = null
    ) {
        try {
            val riskLevel = decision?.riskLevel ?: "Blocked"
            val riskScore = decision?.riskScore ?: 0.95
            val explanationSummary = decision?.explanationSummary
                ?: "This domain was blocked by PhishGuard VPN to protect against phishing attacks."
            val scanResultJson = decision?.scanResultJson ?: ""

            val intent = Intent(this, BlockedUrlOverlayActivity::class.java).apply {
                // Standardised extras using NotificationTapInterceptor constants
                // for consistency across all blocking surfaces
                putExtra(com.phishguard.scanner.NotificationTapInterceptor.EXTRA_DETECTED_URL, "https://$domain")
                putExtra(com.phishguard.scanner.NotificationTapInterceptor.EXTRA_DOMAIN, domain)
                putExtra(com.phishguard.scanner.NotificationTapInterceptor.EXTRA_RISK_LEVEL, riskLevel)
                putExtra(com.phishguard.scanner.NotificationTapInterceptor.EXTRA_EXPLANATION_SUMMARY, explanationSummary)
                putExtra(com.phishguard.scanner.NotificationTapInterceptor.EXTRA_SOURCE_APP, "PhishGuard VPN")
                putExtra(com.phishguard.scanner.NotificationTapInterceptor.EXTRA_SCAN_RESULT_JSON, scanResultJson)

                // Legacy extras for backward compatibility
                putExtra("extra_blocked_url", "https://$domain")
                putExtra("extra_risk_score", riskScore)
                putExtra("extra_threat_type", riskLevel)

                // Use FLAG_ACTIVITY_NEW_TASK | FLAG_ACTIVITY_MULTIPLE_TASK to
                // launch the overlay in its own task stack so it appears on top
                // of the browser (not inside the PhishGuard app).
                // FLAG_ACTIVITY_NO_USER_ACTION prevents the browser from being
                // interrupted by activity lifecycle callbacks.
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                addFlags(Intent.FLAG_ACTIVITY_MULTIPLE_TASK)
                addFlags(Intent.FLAG_ACTIVITY_NO_USER_ACTION)
            }
            startActivity(intent)
        } catch (e: Exception) {
            // Overlay launch is non-critical — silently ignore
        }
    }

    private fun startPacketProcessing() {
        vpnJob = serviceScope.launch {
            val inputStream = FileInputStream(tunnelFileDescriptor?.fileDescriptor)
            val outputStream = FileOutputStream(tunnelFileDescriptor?.fileDescriptor)

            val startTime = System.currentTimeMillis()

            while (isActive && isRunning.get()) {
                // Check pause state
                if (isPaused.get()) {
                    if (System.currentTimeMillis() >= pauseEndTime) {
                        // Auto-resume after pause duration
                        resumeVpn()
                    } else {
                        // Sleep while paused
                        kotlinx.coroutines.delay(PAUSE_CHECK_INTERVAL_MS)
                        continue
                    }
                }

                // Process packets
                var packetsThisCycle = 0
                while (packetsThisCycle < MAX_PACKETS_PER_CYCLE && isActive && isRunning.get()) {
                    val packet = packetForwarder.readPacket(inputStream) ?: break

                    // Update data processed on shared engine
                    urlBlockingEngine.recordDataProcessed(packet.size.toLong())

                    // Track the last blocked domain and its full blocking decision
                    // for the overlay intent bridge. Using makeDecision() instead of
                    // shouldBlock() ensures we get the full scan result data (risk level,
                    // explanation summary, scan result JSON) to pass to the overlay.
                    var lastBlockedDecision: BlockingDecision? = null

                    // Inspect and handle packet
                    val action = packetForwarder.inspectPacket(packet) { domain ->
                        val decision = urlBlockingEngine.makeDecision(domain)
                        if (decision.shouldBlock) {
                            lastBlockedDecision = decision
                        }
                        decision.shouldBlock
                    }

                    when (action) {
                        is PacketAction.Block -> {
                            // Write blocking response
                            packetForwarder.writePacket(outputStream, action.responsePacket)
                            // Show visual overlay with full scan result data
                            lastBlockedDecision?.let { decision ->
                                showBlockedUrlOverlay(decision.matchedEntry ?: "unknown", decision)
                            }
                        }
                        is PacketAction.Forward -> {
                            // Forward DNS query to real DNS server
                            val ipHeaderLength = ((packet[VpnPacketForwarder.IP_VERSION_IHL].toInt() and 0x0F) * 4)
                            val response = packetForwarder.forwardDnsQuery(packet, ipHeaderLength)
                            if (response != null) {
                                packetForwarder.writePacket(outputStream, response)
                            }
                        }
                        is PacketAction.Drop -> {
                            // Show visual overlay with full scan result data
                            lastBlockedDecision?.let { decision ->
                                showBlockedUrlOverlay(decision.matchedEntry ?: "unknown", decision)
                            }
                        }
                        is PacketAction.PassThrough -> {
                            // Forward packet to real destination
                            packetForwarder.writePacket(outputStream, packet)
                        }
                    }

                    packetsThisCycle++
                }

                // Brief pause between cycles to prevent CPU spinning
                if (packetsThisCycle >= MAX_PACKETS_PER_CYCLE) {
                    kotlinx.coroutines.delay(PACKET_POLL_INTERVAL_MS.toLong())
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
            stopVpn()
            startVpn()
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

        // Filter to only include installed apps
        val packageManager = packageManager
        browserApps.removeAll { pkg ->
            try {
                packageManager.getPackageInfo(pkg, 0)
                false // Package exists — keep it
            } catch (e: Exception) {
                true // Package not installed — remove it
            }
        }
    }

    private fun loadSplitTunnelMode() {
        // Use runBlocking to load synchronously during onCreate(),
        // preventing a race condition where startVpn() could be called
        // before the split tunnel mode is loaded from the database.
        // Previously this was launched on the IO dispatcher, which meant
        // startVpn() could read splitTunnelMode before it was set.
        try {
            val modeStr = kotlinx.coroutines.runBlocking {
                PhishGuardApp.instance.database.settingsDao().getString(
                    SettingsEntity.KEY_VPN_SPLIT_TUNNEL_MODE,
                    SplitTunnelMode.BROWSERS_ONLY.name
                )
            }
            splitTunnelMode = try {
                SplitTunnelMode.valueOf(modeStr)
            } catch (e: Exception) {
                SplitTunnelMode.BROWSERS_ONLY
            }
        } catch (e: Exception) {
            splitTunnelMode = SplitTunnelMode.BROWSERS_ONLY
        }
    }

    // ── Cleanup ────────────────────────────────────────────────────────────────

    private fun cleanup() {
        try {
            tunnelFileDescriptor?.close()
        } catch (e: Exception) {
            // Ignore
        }
        tunnelFileDescriptor = null
    }
}
