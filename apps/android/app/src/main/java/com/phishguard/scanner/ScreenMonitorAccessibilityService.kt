/**
 * Accessibility Service for proactive screen content monitoring.
 *
 * AGENT_ANDROID — Sprint 15: Accessibility Service for screen content monitoring (S15-T1)
 * AGENT_ANDROID — Sprint 15: Performance optimization for real-time scanning (S15-T6)
 *
 * Monitors screen content changes in real-time by observing accessibility events.
 * Extracts text from all visible UI elements across any app and detects URLs
 * for proactive phishing protection. This is the Android equivalent of the
 * Chrome extension's MutationObserver + IntersectionObserver for proactive
 * DOM scanning.
 *
 * # Architecture
 *
 * ```
 * [AccessibilityEvent] → [Event Filtering] → [Debouncer (300ms)]
 *     → [Node Tree Diffing] → [Text Change Detection]
 *     → [URL Extraction] → [Batch Collector]
 *     → [ScannerService.scanBatch()] → [Result Handling]
 * ```
 *
 * # Performance Optimizations (S15-T6)
 *
 * - **Adaptive scan frequency**: Adjusts scan interval based on user activity
 *   (typing: 1s, static: 5s, app switch: immediate, doze: none).
 * - **Node tree diffing**: Only processes changed nodes, not the entire tree.
 * - **Text change detection**: Only extracts URLs from changed text segments.
 * - **Accessibility event filtering**: Only processes events from relevant apps
 *   (messaging, social, email, browser).
 * - **Power-saving mode**: Reduces scan frequency when battery < 20%.
 * - **Doze mode handling**: Pauses scanning when device is in doze mode.
 * - **JNI batch scan optimization**: Accumulates URLs and calls batch_scan
 *   with max 20 URLs per call.
 *
 * # Privacy
 *
 * - Raw screen content is NEVER stored in database, logs, or shared preferences
 *   (RULE-P3, RULE-P5).
 * - Only URLs are extracted — all non-URL text is immediately discarded.
 * - No screen content is logged in release builds.
 * - The service only activates after explicit user permission.
 * - The app does not monitor its own UI (infinite loop prevention).
 * - Sensitive apps (banking, password managers) are excluded from monitoring.
 */
package com.phishguard.scanner

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.AccessibilityServiceInfo
import android.app.ActivityManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Build
import android.os.PowerManager
import android.util.Log
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

import com.phishguard.BuildConfig
import com.phishguard.PhishGuardApp
import com.phishguard.data.entity.SettingsEntity
import com.phishguard.ui.blocked.BlockedUrlOverlayActivity
import com.phishguard.vpn.VpnStatusManager
import com.phishguard.scanner.FeatureSource
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.coroutines.flow.launchIn
import kotlinx.coroutines.flow.onEach
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Accessibility Service that monitors screen content for URL detection.
 *
 * This service observes accessibility events from all apps (except those
 * opted out) and extracts URLs from visible screen text. Detected URLs
 * are passed to the ScannerService for phishing analysis.
 */
class ScreenMonitorAccessibilityService : AccessibilityService() {

    private val TAG = "ScreenMonitorService"
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val isInitialised = AtomicBoolean(false)
    private val isMonitoringEnabled = AtomicBoolean(false)

    // Dedicated components (Audit Issue 5 isolation)
    private lateinit var monitoringManager: MonitoringManager
    private lateinit var overlayCoordinator: OverlayCoordinator
    private var syncEngine: RealtimeOverlaySyncEngine? = null
    private lateinit var eventRouter: AccessibilityEventRouter
    private var interceptionCoordinator: InterceptionCoordinator? = null
    private lateinit var watchdogWorker: WatchdogWorker
    private var scanJob: Job? = null

    override fun onCreate() {
        super.onCreate()
        monitoringManager = MonitoringManager(this)
        Log.i(TAG, "Screen monitor accessibility service created")
    }

    override fun onDestroy() {
        monitoringManager.stop()
        if (::watchdogWorker.isInitialized) watchdogWorker.stop()
        scanJob?.cancel()
        scope.cancel()
        isInitialised.set(false)
        PhishGuardApp.instance.screenContentPrivacyManager.onServiceStopped()
        super.onDestroy()
        Log.i(TAG, "Screen monitor service destroyed")
    }

    // ── Accessibility Service Callbacks ───────────────────────────────────────

    override fun onServiceConnected() {
        serviceInfo = (serviceInfo ?: AccessibilityServiceInfo()).apply {
            eventTypes = AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED or
                    AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED or
                    AccessibilityEvent.TYPE_VIEW_SCROLLED or
                    AccessibilityEvent.TYPE_VIEW_TEXT_CHANGED or
                    AccessibilityEvent.TYPE_VIEW_CLICKED
            flags = AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS or
                    AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS
            notificationTimeout = 0
            packageNames = null
        }
        
        if (!isInitialised.get()) {
            initialiseService()
        }
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent) {
        if (!isInitialised.get()) return
        eventRouter.route(event)
    }

    private fun initialiseService() {
        scope.launch {
            Log.d(TAG, "Starting initialization loop")
            while (!isInitialised.get() && isActive) {
                try {
                    val app = PhishGuardApp.instance
                    val scannerService = app.scannerService
                    if (scannerService == null) {
                        Log.d(TAG, "Waiting for scannerService...")
                        delay(1000)
                        continue
                    }

                    Log.d(TAG, "Initializing core services...")
                    // 1. Initialize Monitoring
                    monitoringManager.start()

                    // 2. Initialize Overlay Coordinator
                    overlayCoordinator = OverlayCoordinator(
                        context = this@ScreenMonitorAccessibilityService,
                        scope = scope,
                        scannerService = scannerService,
                        nodeParser = AccessibilityNodeParser()
                    )

                    // 3. Attempt to start Overlay Service (Privileged context)
                    try {
                        val overlayIntent = Intent(this@ScreenMonitorAccessibilityService, ThreatBadgeOverlayService::class.java).apply {
                            action = ThreatBadgeOverlayService.ACTION_START
                        }
                        startService(overlayIntent)
                        Log.i(TAG, "Triggered overlay service start from accessibility context")
                    } catch (e: Exception) {
                        Log.e(TAG, "Failed to start overlay service: ${e.message}")
                    }

                    // 4. Initialize Interception
                    val interceptor = InterceptionCoordinator(
                        context = this@ScreenMonitorAccessibilityService,
                        scanResultCache = overlayCoordinator.getScanResultCache(),
                        onScanAsync = { url, pkg -> scanClickedUrlAsync(url, pkg) }
                    )
                    interceptionCoordinator = interceptor

                    // 5. Initialize Sync Engine (deferred or nullable)
                    var overlayService = ThreatBadgeOverlayService.instance
                    var positionManager = overlayService?.badgePositionManager
                    
                    if (overlayService != null && positionManager != null) {
                        syncEngine = RealtimeOverlaySyncEngine(overlayService, positionManager)
                        Log.i(TAG, "Sync engine initialized with active overlay")
                    } else {
                        Log.w(TAG, "Overlay service not ready yet, using minimal sync")
                        syncEngine = null
                    }

                    // 6. Initialize Event Router
                    eventRouter = AccessibilityEventRouter(
                        service = this@ScreenMonitorAccessibilityService,
                        syncEngine = syncEngine,
                        clickIntercepter = { ev, pkg -> interceptor.handleInterception(ev, pkg) },
                        scanningDebouncer = { debounceApiScan() },
                        filter = { ev -> monitoringManager.isAllowed(ev.packageName?.toString() ?: "") }
                    )

                    watchdogWorker = WatchdogWorker(
                        context = this@ScreenMonitorAccessibilityService, 
                        scope = scope, 
                        healthChecks = listOf { overlayCoordinator.getAnalysisHeartbeat() }
                    )
                    watchdogWorker.start()

                    isInitialised.set(true)
                    PhishGuardApp.instance.screenContentPrivacyManager.onServiceStarted()
                    Log.i(TAG, "Screen monitor service initialised with decoupled architecture")

                    // Observe monitoring setting
                    scope.launch {
                        app.database.settingsDao()
                            .observeBoolean(com.phishguard.data.entity.SettingsEntity.KEY_SCREEN_MONITORING_ENABLED)
                            .collect { enabled -> isMonitoringEnabled.set(enabled) }
                    }
                } catch (e: Exception) {
                    Log.w(TAG, "Retrying initialization: ${e.message}")
                    delay(2000)
                }
            }
        }
    }

    private fun debounceApiScan() {
        scanJob?.cancel()
        scanJob = scope.launch {
            delay(100) // 100ms debounce
            if (isMonitoringEnabled.get() && isInitialised.get()) {
                triggerImmediateScan()
            }
        }
    }

    private fun triggerImmediateScan() {
        Log.d(TAG, "Triggering immediate scan")
        val rootNode = try { rootInActiveWindow } catch (e: Exception) { null }
        if (rootNode == null) {
            // No active/accessible window (e.g., app closed, screen locked/blank). Clear overlays immediately.
            ThreatBadgeOverlayService.instance?.handleClearAll()
            return
        }
        val packageName = rootNode.packageName?.toString() ?: ""
        overlayCoordinator.processScreenContent(rootNode, packageName)
        rootNode.recycle()
    }

    private fun scanClickedUrlAsync(url: String, packageName: String) {
        val service = PhishGuardApp.instance.scannerService ?: return
        scope.launch {
            val result = withTimeoutOrNull(5000) {
                service.scanUrl(url, ScanContext.BROWSER_CLICK)
            } ?: return@launch

            overlayCoordinator.getScanResultCache()[url.lowercase()] = result
            if (result.riskLevel.uppercase() in listOf("MEDIUM", "HIGH", "CRITICAL", "DANGEROUS", "BLOCKED")) {
                startActivity(
                    com.phishguard.ui.blocked.BlockedUrlOverlayActivity.createIntent(
                        this@ScreenMonitorAccessibilityService, url, result.domain, result.riskLevel,
                        result.explanationSummary, packageName, packageName, result.rawJson
                    ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                )
            }
        }
    }

    override fun onInterrupt() {
        Log.w(TAG, "Service interrupted")
    }

    companion object {
        private const val TAG = "PhishGuardAccessibility"
    }
}
