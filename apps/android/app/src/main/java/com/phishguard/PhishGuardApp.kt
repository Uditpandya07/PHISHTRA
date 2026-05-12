/**
 * PhishGuard Android Application class.
 *
 * AGENT_ANDROID — Sprint 11: Android Gradle project scaffold
 * AGENT_ANDROID — Sprint 11: Room database setup
 * AGENT_ANDROID — Sprint 11: ScannerService
 *
 * Responsibilities:
 * - Initialise the Room database singleton
 * - Initialise the Rust native scanner library
 * - Provide application-level dependency access
 * - No telemetry, analytics, or crash-reporting initialisation
 */
package com.phishguard

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Intent
import android.os.Build
import android.util.Log
import androidx.work.Configuration
import androidx.work.WorkManager
import com.phishguard.data.AppDatabase
import com.phishguard.scanner.AppMonitoringSyncManager
import com.phishguard.scanner.CrashHandler
import com.phishguard.scanner.PauseMonitoringNotificationManager
import com.phishguard.scanner.ProactiveFeatureCoordinator
import com.phishguard.scanner.RustBridge
import com.phishguard.scanner.ScannerService
import com.phishguard.scanner.ScreenContentPrivacyManager
import com.phishguard.scanner.SharedScanResultCache
import com.phishguard.scanner.ThreatScorer
import com.phishguard.ui.onboarding.OnboardingFlowActivity
import com.phishguard.vpn.OemCompatibility
import com.phishguard.vpn.UrlBlockingEngine
import com.phishguard.vpn.VpnHealthCheckWorker
import com.phishguard.vpn.VpnStatusManager
import com.phishguard.vpn.VpnWatchdog
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

class PhishGuardApp : Application(), Configuration.Provider {


    /** Application-scoped Room database instance. */
    lateinit var database: AppDatabase
        private set

    /** Application-scoped scanner service. */
    lateinit var scannerService: ScannerService
        private set

    /** Application-scoped shared scan result cache for proactive features. */
    lateinit var sharedScanResultCache: SharedScanResultCache
        private set

    /** Application-scoped VPN blocking engine. */
    lateinit var urlBlockingEngine: UrlBlockingEngine
        private set

    /** Application-scoped VPN status manager. */
    lateinit var vpnStatusManager: VpnStatusManager
        private set

    /** Application-scoped proactive feature coordinator. */
    lateinit var proactiveFeatureCoordinator: ProactiveFeatureCoordinator
        private set

    /** Application-scoped app monitoring sync manager (S15-T4). */
    lateinit var appMonitoringSyncManager: AppMonitoringSyncManager
        private set

    /** Application-scoped pause monitoring notification manager (S15-T4). */
    lateinit var pauseMonitoringNotificationManager: PauseMonitoringNotificationManager
        private set

    /** Application-scoped screen content privacy manager (S15-T7). */
    lateinit var screenContentPrivacyManager: ScreenContentPrivacyManager
        private set

    private val appScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    /**
     * WorkManager configuration.
     *
     * Required because we disable the default WorkManagerInitializer in the
     * AndroidManifest.xml (to avoid double initialization). This provides
     * WorkManager with the application context it needs.
     */
    override val workManagerConfiguration: Configuration
        get() = Configuration.Builder()
            .setMinimumLoggingLevel(android.util.Log.INFO)
            .build()

    /**
     * App visibility justification for QUERY_ALL_PACKAGES permission.
     *
     * AGENT_ANDROID — Sprint 8, Task 8.6.2 (P25): Core Security Justification
     *
     * PhishGuard requires the QUERY_ALL_PACKAGES permission for the following
     * essential security functions that cannot be achieved without broad
     * package visibility:
     *
     * 1. Browser Detection & Protection (P8):
     *    - Detect installed browsers (Chrome, Firefox, Samsung Internet, Brave, etc.)
     *      to apply browser-specific VPN interception rules (QUIC blocking, DoH blocking)
     *    - Uses PackageManager.getPackageInfo() for each known browser package
     *    - Without this, the app cannot determine which browsers need protection
     *
     * 2. Notification Source Identification (P7):
     *    - Identify which app posted a notification containing a potential phishing URL
     *    - Critical for determining if the notification came from a messaging app,
     *      email client, or other source that may contain user-tapped URLs
     *    - Enables context-aware phishing detection
     *
     * 3. Accessibility Service Targeting (P22):
     *    - Detect which apps are currently in the foreground to apply appropriate
     *      URL scanning rules
     *    - Exclude sensitive apps (banking, password managers) from screen monitoring
     *    - Prevent infinite loop by excluding the app's own UI from monitoring
     *
     * 4. VPN Split-Tunneling (P2):
     *    - Identify browser apps for VPN split-tunneling configuration
     *    - Route only browser traffic through the VPN for URL blocking
     *    - Non-browser apps bypass VPN to minimize battery impact
     *
     * Privacy Safeguards:
     * - No app usage data is collected, stored, or transmitted
     * - Package names are used only for in-memory detection logic
     * - No package information is logged or persisted to database
     * - All processing is 100% offline (no data leaves the device)
     * - Package visibility is not used for advertising, analytics, or tracking
     */
    override fun onCreate() {

        super.onCreate()
        instance = this

        // ── Initialise Room database ────────────────────────────────────────
        database = AppDatabase.create(this)

        // ── Initialise scanner service ───────────────────────────────────────
        scannerService = ScannerService(database)
        sharedScanResultCache = SharedScanResultCache(database)

        // ── P27: Initialise ThreatScorer for false-positive reduction ─────────
        // The ThreatScorer provides confidence-based scoring, explainable
        // detection, reputation tiers, user feedback loop, and warning fatigue
        // prevention. It is wired into both the ScannerService and UrlBlockingEngine.
        val threatScorer = ThreatScorer(
            database = database
        )
        scannerService.threatScorer = threatScorer

        urlBlockingEngine = UrlBlockingEngine(database).apply {
            // Wire the scanner service and shared scan result cache into the
            // URL blocking engine for real-time risk assessment of unknown domains.
            // This enables the VPN to scan domains on-demand via the Rust scanner
            // when they are not found in the blocklist, allowlist, or scan cache.
            this.scannerService = this@PhishGuardApp.scannerService
            this.sharedScanResultCache = this@PhishGuardApp.sharedScanResultCache
            // Wire the ThreatScorer for confidence-based blocking decisions
            this.threatScorer = threatScorer
        }
        vpnStatusManager = VpnStatusManager(this)
        proactiveFeatureCoordinator = ProactiveFeatureCoordinator(
            context = this,
            database = database,
            sharedCache = sharedScanResultCache,
            urlBlockingEngine = urlBlockingEngine,
            vpnStatusManager = vpnStatusManager
        )
        appScope.launch {
            // Initialize the URL blocking engine (loads blocklist/allowlist from database)
            urlBlockingEngine.initialize()
            proactiveFeatureCoordinator.initialize()
        }

        // BUG-10/BUG-11 FIX (Sprint 17): Start the VPN service if VPN blocker
        // was enabled before app restart. This is a fallback in case the
        // ProactiveFeatureCoordinator fails to start the VPN service during
        // initialization (e.g., if the database is not yet available).
        //
        // The coordinator's initialize() method will also attempt to start the
        // VPN service, but this provides an additional safety net to ensure
        // the VPN is running as early as possible in the app lifecycle.
        appScope.launch {
            try {
                val vpnEnabled = database.settingsDao().getBoolean(
                    com.phishguard.data.entity.SettingsEntity.KEY_VPN_BLOCKER_ENABLED,
                    false
                )
                if (vpnEnabled) {
                    // Check if VPN permission has been granted
                    if (android.net.VpnService.prepare(this@PhishGuardApp) == null) {
                        val vpnIntent = Intent(
                            this@PhishGuardApp,
                            com.phishguard.vpn.PhishGuardVpnService::class.java
                        ).apply {
                            action = com.phishguard.vpn.PhishGuardVpnService.ACTION_START
                        }
                        startForegroundService(vpnIntent)
                        Log.i("PhishGuardApp", "BUG-10: PhishGuardVpnService started during app init")
                    } else {
                        Log.w("PhishGuardApp", "BUG-10: VPN permission not granted during app init")
                    }
                }
            } catch (e: Exception) {
                Log.w("PhishGuardApp", "BUG-10: Failed to start VPN during app init: ${e.message}")
            }
        }

        // ── Initialise Rust native scanner ───────────────────────────────────
        RustBridge.initScanner()

        // ── Install local crash handler (S14-T5) ─────────────────────────────
        CrashHandler.install(this)

        // ── Initialise monitoring managers (S15-T4) ──────────────────────────
        appMonitoringSyncManager = AppMonitoringSyncManager(this)
        pauseMonitoringNotificationManager = PauseMonitoringNotificationManager(
            this,
            appMonitoringSyncManager
        )

        // ── Initialise screen content privacy manager (S15-T7) ───────────────
        screenContentPrivacyManager = ScreenContentPrivacyManager(this)

        // ── Create notification channels ─────────────────────────────────────
        createNotificationChannels()

        // ── Create warning notification grouping channels (S16-T5) ───────────
        com.phishguard.scanner.WarningNotificationPriorityManager.createNotificationChannels(this)

        // ── Create VPN notification channel (S17-T1) ─────────────────────────
        // IMPORTANT: This MUST be created before the VPN service is started,
        // otherwise startForeground() will crash with
        // CannotPostForegroundServiceNotificationException.
        vpnStatusManager.createNotificationChannel()

        // ── Task 5.2.5 (P9): OEM Compatibility Diagnostics ────────────────────
        // Log OEM-specific diagnostic information for debugging service
        // persistence issues on different device manufacturers.
        OemCompatibility.getInstance(this).logDiagnostics()

        // ── Task 5.2.6 (P9): Schedule VPN Health Check Worker ────────────────
        // Schedule the periodic VPN health check worker that runs every 15
        // minutes via WorkManager. This provides a secondary health check
        // mechanism alongside the AlarmManager-based VpnWatchdog, ensuring
        // the VPN is restored even if the app process is killed.
        VpnHealthCheckWorker.schedule(this)

        // ── Sprint 8, Task 8.5.2 (P24): Privacy-First Onboarding ─────────────
        // Check if the onboarding flow has been completed. If not, launch the
        // onboarding activity on first launch. This ensures users review the
        // privacy policy and understand each sensitive permission before use.
        startOnboardingIfNeeded()
    }

    /**
     * Starts the privacy-first onboarding flow if it has not been completed yet.
     *
     * AGENT_ANDROID — Sprint 8, Task 8.5.2 (P24): Play Store Policy Compliance
     *
     * The onboarding flow:
     * 1. Welcomes the user and introduces the app's privacy-first approach
     * 2. Shows the privacy policy for review
     * 3. Explains each sensitive permission (Accessibility, Notification, VPN, Overlay)
     * 4. Allows users to skip non-essential features
     * 5. Marks onboarding as complete in settings
     *
     * This is launched asynchronously after a short delay to allow the main
     * activity to initialize first.
     */
    private fun startOnboardingIfNeeded() {
        appScope.launch {
            try {
                val onboardingCompleted = database.settingsDao().getBoolean(
                    "onboarding_flow_completed",
                    false
                )
                if (!onboardingCompleted) {
                    Log.i("PhishGuardApp", "Onboarding not completed — launching onboarding flow")
                    val intent = Intent(this@PhishGuardApp, OnboardingFlowActivity::class.java).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    startActivity(intent)
                } else {
                    Log.i("PhishGuardApp", "Onboarding already completed")
                }
            } catch (e: Exception) {
                Log.w("PhishGuardApp", "Failed to check onboarding status: ${e.message}")
            }
        }
    }

    /**
     * Request battery optimization exclusion for the app.
     *
     * AGENT_ANDROID — Sprint 5, Task 5.2.1 (P9): Battery Optimization Exclusion
     *
     * On first launch, requests the user to disable battery optimization for
     * the app via Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS.
     * This is critical for VPN service persistence on Android 6+.
     *
     * The request is only made if:
     * 1. The device is running Android 6.0 (API 23) or higher
     * 2. The app is not already exempt from battery optimization
     * 3. The user has not previously dismissed the request
     *
     * @param isFirstLaunch Whether this is the first launch of the app.
     */
    fun requestBatteryOptimizationExclusion(isFirstLaunch: Boolean) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return

        val oemCompat = OemCompatibility.getInstance(this)
        if (oemCompat.isBatteryOptimizationExempt()) {
            Log.i("PhishGuardApp", "Already exempt from battery optimization")
            return
        }

        // Only request on first launch or if user hasn't dismissed before
        if (!isFirstLaunch) return

        try {
            val intent = Intent(
                android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS
            ).apply {
                data = android.net.Uri.parse("package:$packageName")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(intent)
            Log.i("PhishGuardApp", "Battery optimization exclusion requested")
        } catch (e: Exception) {
            Log.w("PhishGuardApp", "Failed to request battery optimization exclusion: ${e.message}")
        }
    }

    /**
     * Create notification channels for warning notifications (S12-T5).
     * Safe to call multiple times — Android ignores duplicate channels.
     */
    private fun createNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return

        val manager = getSystemService(NotificationManager::class.java)

        val warningChannel = NotificationChannel(
            CHANNEL_WARNING,
            getString(R.string.notification_channel_warning),
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Phishing URL warnings detected by PhishGuard"
            enableVibration(true)
            setShowBadge(true)
        }

        val dangerousChannel = NotificationChannel(
            CHANNEL_DANGEROUS,
            getString(R.string.notification_channel_dangerous),
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Critical phishing alerts requiring immediate attention"
            enableVibration(true)
            setShowBadge(true)
        }

        val scanningChannel = NotificationChannel(
            CHANNEL_SCANNING,
            getString(R.string.notification_channel_scanning),
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Background URL scanning status"
            setShowBadge(false)
        }

        val accessibilityChannel = NotificationChannel(
            CHANNEL_ACCESSIBILITY,
            getString(R.string.notification_channel_accessibility),
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Screen monitoring service status"
            setShowBadge(false)
        }

        val overlayChannel = NotificationChannel(
            CHANNEL_OVERLAY,
            getString(R.string.notification_channel_overlay),
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Threat badge overlay service status"
            setShowBadge(false)
        }

        val monitoringStatusChannel = NotificationChannel(
            CHANNEL_MONITORING_STATUS,
            getString(R.string.notification_channel_monitoring_status),
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Screen monitoring pause/resume status"
            setShowBadge(false)
            enableVibration(false)
            enableLights(false)
            setSound(null, null)
        }

        val blockedUrlChannel = NotificationChannel(
            CHANNEL_BLOCKED_URL,
            getString(R.string.notification_channel_blocked_url),
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Blocked URL warnings — shown when a phishing URL is intercepted before opening"
            enableVibration(true)
            setShowBadge(true)
        }

        // Create clipboard monitoring notification channel (S16-T6)
        val clipboardChannel = NotificationChannel(
            CHANNEL_CLIPBOARD,
            "Clipboard URL Warnings",
            NotificationManager.IMPORTANCE_DEFAULT
        ).apply {
            description = "Warnings when suspicious URLs are copied to clipboard"
            setShowBadge(true)
        }

        manager.createNotificationChannel(warningChannel)
        manager.createNotificationChannel(dangerousChannel)
        manager.createNotificationChannel(scanningChannel)
        manager.createNotificationChannel(accessibilityChannel)
        manager.createNotificationChannel(overlayChannel)
        manager.createNotificationChannel(monitoringStatusChannel)
        manager.createNotificationChannel(blockedUrlChannel)
        manager.createNotificationChannel(clipboardChannel)
    }

    companion object {
        /** Notification channel IDs. */
        const val CHANNEL_WARNING = "phishguard_warning"
        const val CHANNEL_DANGEROUS = "phishguard_dangerous"
        const val CHANNEL_SCANNING = "phishguard_scanning"
        const val CHANNEL_ACCESSIBILITY = "phishguard_accessibility"
        const val CHANNEL_OVERLAY = "phishguard_overlay"
        const val CHANNEL_MONITORING_STATUS = "phishguard_monitoring_status"
        const val CHANNEL_BLOCKED_URL = "phishguard_blocked_url"
        const val CHANNEL_CLIPBOARD = "phishguard_clipboard"

        /** Global application instance. */
        lateinit var instance: PhishGuardApp
            private set
    }

}
