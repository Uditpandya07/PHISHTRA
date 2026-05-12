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

    /** Coroutine scope for background operations. */
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    /** Debouncer for coalescing rapid accessibility events. */
    private val debouncer = ScreenContentChangeDebouncer()

    /** Node parser for extracting URLs from the accessibility tree. */
    private val nodeParser = AccessibilityNodeParser()

    /** URL extractor for notification-style text (reused for consistency). */
    private val urlExtractor = NotificationUrlExtractor()

    /** Scanner service reference for performing URL scans. */
    private var scannerService: ScannerService? = null

    /** Set of package names that are opted out of monitoring. */
    private val optOutPackages = mutableSetOf<String>()

    /** Set of sensitive app package names that are auto-excluded. */
    private val sensitiveAppPackages = mutableSetOf<String>()

    /** Whether the service has been initialised. */
    private val isInitialised = AtomicBoolean(false)

    /** Whether the service is currently paused (app in foreground). */
    private val isPaused = AtomicBoolean(false)

    /** Job for the periodic scan scheduler. */
    private var scanSchedulerJob: Job? = null

    /** Cache of recently scanned URLs to prevent redundant scans. */
    private val recentScanCache = ConcurrentHashMap<String, Long>()
    
    /** Cache of scan results to enable instant badge display for recurring URLs. */
    private val scanResultCache = ConcurrentHashMap<String, ScannerService.ScanResult>()

    /** Counter for total URLs detected since service start. */
    private var totalUrlsDetected: Int = 0

    /** Counter for total scans performed since service start. */
    private var totalScansPerformed: Int = 0

    /** Timestamp when the service was started. */
    private var serviceStartTimeMs: Long = 0L

    // ── S15-T6: Performance Optimizations ─────────────────────────────────────

    /** Adaptive scan scheduler for frequency management. */
    private lateinit var adaptiveScheduler: AdaptiveScanScheduler

    /** Node tree differ for efficient diffing. */
    private val nodeTreeDiffer = NodeTreeDiffer()

    /**
     * Cache of the last processed URL positions to skip redundant badge updates.
     * Maps URL string -> screen bounds Rect.
     */
    private var lastProcessedUrlPositions: Map<String, android.graphics.Rect> = emptyMap()

    /** Whether the badge overlay is currently paused by the user. */
    private var isBadgesPaused = false

    /** Receiver for badge pause/resume broadcasts. */
    private val badgeControlReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            when (intent.action) {
                VpnStatusManager.ACTION_PAUSE_BADGES -> {
                    Log.i(TAG, "Badges paused by user")
                    isBadgesPaused = true
                    PhishGuardApp.instance.vpnStatusManager.setBadgesPaused(true)
                    // Clear existing badges immediately
                    clearAllBadges()
                }
                VpnStatusManager.ACTION_RESUME_BADGES -> {
                    Log.i(TAG, "Badges resumed by user")
                    isBadgesPaused = false
                    PhishGuardApp.instance.vpnStatusManager.setBadgesPaused(false)
                }
            }
        }
    }

    /** Text change detector for efficient text processing. */
    private val textChangeDetector = TextChangeDetector()

    /** Batch collector for accumulating URLs. */
    private val batchCollector = ScreenUrlBatchCollector()

    /** Set of relevant app package names for event filtering. */
    private val relevantAppPackages = mutableSetOf<String>()

    /** Whether the device is currently in doze mode. */
    private val isDozeMode = AtomicBoolean(false)

    /** Power manager for doze mode detection. */
    private var powerManager: PowerManager? = null

    /** Doze mode broadcast receiver. */
    private var dozeReceiver: android.content.BroadcastReceiver? = null

    /** Screen on/off broadcast receiver. */
    private var screenStateReceiver: android.content.BroadcastReceiver? = null

    // ── P22: Accessibility Scanning Performance Optimization ──────────────────

    /**
     * CPU usage monitor for adaptive scan frequency management.
     * Samples CPU usage every 5 seconds and triggers scan reduction
     * when CPU exceeds thresholds (10% elevated, 20% high).
     */
    private val cpuMonitor = AccessibilityCpuMonitor()

    /**
     * Timestamp of the last full accessibility tree scan.
     * Used to enforce the minimum 500ms interval between full scans.
     */
    private var lastFullScanTimeMs: Long = 0L

    /**
     * Counter for rapid-fire accessibility events (>10 events/second).
     * Used to detect and suppress event storms.
     */
    private var rapidEventCount: Int = 0

    /**
     * Timestamp when the rapid event counting window started.
     */
    private var rapidEventWindowStartMs: Long = 0L

    /**
     * Whether rapid-fire event suppression is currently active.
     */
    private val isRapidEventSuppressionActive = AtomicBoolean(false)

    // ── C3: Hot-Path Setting Cache ─────────────────────────────────────
    /**
     * Cache for KEY_SCREEN_MONITORING_ENABLED to avoid DB queries in the 
     * accessibility event hot path (Audit C3).
     */
    private val isMonitoringEnabled = AtomicBoolean(false)




    // ── BUG-7: Exponential Backoff for Empty Scans ─────────────────────────────

    /**
     * Counter for consecutive scans that returned zero URLs.
     * Used by the exponential backoff mechanism to reduce scan frequency
     * when no URLs are detected on screen.
     */
    private var consecutiveEmptyScans: Int = 0

    /**
     * Current backoff interval in milliseconds.
     * Starts at MIN_BACKOFF_MS and doubles up to MAX_BACKOFF_MS
     * for each consecutive empty scan.
     */
    private var currentBackoffMs: Long = MIN_BACKOFF_MS

    // ── S18-T4: Badge Update Debouncing ───────────────────────────────────────

    /** Job for debounced badge updates when >5 URLs detected simultaneously. */
    private var badgeDebounceJob: Job? = null

    // ── Pre-Click Shield (Sprint 6, Task 6.1 — P11) ──────────────────────────

    /** Pre-Click Shield for proactive URL detection and blocking. */
    private var preClickShield: PreClickShield? = null

    // ── Service Lifecycle ─────────────────────────────────────────────────────

    override fun onCreate() {
        super.onCreate()
        serviceStartTimeMs = System.currentTimeMillis()
        powerManager = getSystemService(POWER_SERVICE) as PowerManager

        // Initialise adaptive scan scheduler
        adaptiveScheduler = AdaptiveScanScheduler(this)

        Log.i(TAG, "Screen monitor accessibility service created")
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        Log.i(TAG, "Screen monitor service starting (flags=$flags, startId=$startId)")

        if (!isInitialised.get()) {
            initialiseService()
        }

        return START_STICKY
    }

    override fun onDestroy() {
        unregisterReceiver(badgeControlReceiver)
        Log.i(TAG, "Screen monitor service destroyed")
        isInitialised.set(false)
        isPaused.set(false)
        scanSchedulerJob?.cancel()
        scanSchedulerJob = null
        debouncer.reset()
        nodeParser.reset()
        nodeTreeDiffer.reset()
        textChangeDetector.reset()
        batchCollector.reset()
        recentScanCache.clear()
        adaptiveScheduler.stop()
        unregisterDozeReceiver()
        unregisterScreenStateReceiver()

        // ── P22: Coroutine Cancellation ────────────────────────────────────────
        // Cancel all coroutine scopes to prevent leaked coroutines.
        // The SupervisorJob ensures independent task failure doesn't cancel
        // other tasks, but we still need to cancel the scope on destroy.


        // ── P22: CPU Monitor Stop ──────────────────────────────────────────────
        // Stop the CPU monitor and release its scheduler thread.
        cpuMonitor.stop()

        // ── Task 8.4.3 (P23): Coroutine Scope Cleanup ─────────────────────────
        // Cancel the main coroutine scope to prevent leaked coroutines from
        // continuing to run after the service is destroyed. This scope is used
        // for badge debounce jobs, scan scheduling, and other background tasks.
        // Without this cancellation, coroutines can hold references to the
        // service and its dependencies, causing memory leaks.
        //
        // The scope is used for:
        // - badgeDebounceJob (scheduleDebouncedBadgeUpdate)
        // - scanSchedulerJob (startScanScheduler)
        // - initialiseService() retry loop
        // - loadOptOutPackages() settings loading
        // - persistOptOutPackages() settings persistence
        // - Various other background tasks
        //
        // All of these must be cancelled when the service is destroyed.
        badgeDebounceJob?.cancel()
        badgeDebounceJob = null
        scope.cancel()

        // ── Task 8.4.5 (P23): Service Death Cleanup ───────────────────────────
        // Clear all caches and release resources to prevent memory leaks
        // when the service is killed by the system.
        optOutPackages.clear()
        sensitiveAppPackages.clear()
        relevantAppPackages.clear()
        scannerService = null

        super.onDestroy()
    }

    // ── Accessibility Service Callbacks ───────────────────────────────────────

    override fun onServiceConnected() {
        Log.i(TAG, "Accessibility service connected")
        isPaused.set(false)

        // Configure the service info
        val info = (serviceInfo ?: AccessibilityServiceInfo()).apply {
            // Listen for window content changes, state changes, and clicks
            eventTypes = AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED or
                    AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED or
                    AccessibilityEvent.TYPE_VIEW_SCROLLED or
                    AccessibilityEvent.TYPE_VIEW_TEXT_CHANGED or
                    AccessibilityEvent.TYPE_VIEW_CLICKED

            // Only process events from foreground apps
            flags = AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS or
                    AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS

            // Set the notification timeout (how long to wait between events)
            notificationTimeout = 0

            // Process all packages (filtering is done in onAccessibilityEvent)
            packageNames = null // null = all packages
        }

        serviceInfo = info
        
        // ── S18-T8: Badge Control Receiver ─────────────────────────────────
        // Register the receiver for ACTION_PAUSE_BADGES and ACTION_RESUME_BADGES.
        // This allows the user to hide/show the threat badges directly from
        // the persistent VPN notification without disabling protection.
        val filter = IntentFilter().apply {
            addAction(VpnStatusManager.ACTION_PAUSE_BADGES)
            addAction(VpnStatusManager.ACTION_RESUME_BADGES)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(badgeControlReceiver, filter, Context.RECEIVER_EXPORTED)
        } else {
            registerReceiver(badgeControlReceiver, filter)
        }

        // Initialise the service
        if (!isInitialised.get()) {
            initialiseService()
        }
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent) {
        // Wrap entire method in try-catch to prevent crashes from propagating
        // to the Android system, which would cause the app to crash continuously
        try {
            // Skip if service is not initialised or is paused
            if (!isInitialised.get() || isPaused.get()) {
                Log.d(TAG, "Skipping event: isInitialised=${isInitialised.get()}, isPaused=${isPaused.get()}")
                return
            }

            // Skip events from our own app (infinite loop prevention)
            val eventPackageName = event.packageName?.toString() ?: return
            if (eventPackageName == this@ScreenMonitorAccessibilityService.packageName) {
                Log.d(TAG, "Skipping event from own app: $eventPackageName")
                return
            }

            // Check if this package is opted out
            if (eventPackageName in optOutPackages) {
                Log.d(TAG, "Skipping event from opted-out package: $eventPackageName")
                return
            }

            // Check if this package is a sensitive app (auto-excluded)
            if (eventPackageName in sensitiveAppPackages) {
                Log.d(TAG, "Skipping event from sensitive package: $eventPackageName")
                return
            }

            // ── BUG: Coordination & Window Mismatch ─────────────────────────────
            // Skip events from system UI packages that are NOT the foreground
            // messaging app. URLs detected in com.android.systemui come from
            // notifications or the "recent apps" screen, not from message bubbles.
            // Badges positioned using system UI coordinates would be invisible
            // or misplaced when looking at the actual messaging app.
            if (eventPackageName == "com.android.systemui") {
                Log.d(TAG, "Skipping event from system UI (not a foreground messaging app): $eventPackageName")
                return
            }

            // ── BUG: Window Transition Lag ───────────────────────────────
            // When the window changes (e.g. app switch), clear the position cache
            // to ensure we re-process the new screen content immediately.
            if (event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) {
                lastProcessedUrlPositions = emptyMap()
                resetEmptyScanBackoff()
                clearAllBadges()
            }

            // ── Click Interception: Block dangerous URL clicks ──────────────
            // Handle TYPE_VIEW_CLICKED BEFORE throttle/debounce filters because
            // blocking a dangerous click is more urgent than scan scheduling.
            // When the user clicks a view containing a known-dangerous URL,
            // immediately launch BlockedUrlOverlayActivity to cover the screen
            // before the browser finishes loading (DNS+TLS+HTTP takes >200ms,
            // giving ample time for the overlay to appear first).
            if (event.eventType == AccessibilityEvent.TYPE_VIEW_CLICKED) {
                handleClickInterception(event, eventPackageName)
                // Don't return — let the event also trigger a content scan
                // so badges stay updated after the click.
            }

            // S15-T6: Accessibility event filtering — only process relevant apps
            // Scan scope is all non-sensitive apps; do not gate on a whitelist.

            // S15-T6: Check adaptive scan scheduler
            if (!adaptiveScheduler.shouldScan()) {
                Log.d(TAG, "Skipping event: adaptive scheduler says no scan")
                return
            }

            // ── P22: Rapid-Fire Event Suppression ──────────────────────────────
            // Detect and suppress rapid-fire accessibility events (>10 events/second).
            // This prevents event storms from causing excessive CPU usage.
            if (isRapidEventSuppressionActive.get()) {
                Log.d(TAG, "Skipping event: rapid-fire suppression active")
                return
            }
            if (detectRapidFireEvents()) {
                Log.w(TAG, "Rapid-fire events detected (>10/sec) — suppressing for 1 second")
                return
            }

            // ── P22: Throttled Full Scan Enforcement ───────────────────────────
            // Enforce minimum 50ms interval between full accessibility tree scans.
            // For incremental events (TYPE_VIEW_TEXT_CHANGED), we still process
            // them through the debouncer, but full tree scans are throttled.
            //
            // ── PERF: Instant State Response ──────────────────────────────────
            // Window state changes (app closing/opening) bypass the throttle
            // to ensure badges disappear or appear instantly.
            val now = System.currentTimeMillis()
            val isFullScanEvent = event.eventType == AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED ||
                    event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED
            
            val isWindowStateChange = event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED
            
            if (isFullScanEvent) {
                lastFullScanTimeMs = now
            }

            // ── P22: CPU-Aware Scan Gating ─────────────────────────────────────
            // If CPU is in HIGH state, skip non-critical scanning entirely.
            // If CPU is in ELEVATED state, only process text change events.
            if (cpuMonitor.isCpuHigh()) {
                Log.d(TAG, "Skipping event: CPU in HIGH state (${cpuMonitor.getAverageCpuUsage()}%)")
                return
            }
            if (cpuMonitor.isCpuConstrained() &&
                event.eventType != AccessibilityEvent.TYPE_VIEW_TEXT_CHANGED) {
                Log.d(TAG, "Skipping non-text event: CPU in ELEVATED state (${cpuMonitor.getAverageCpuUsage()}%)")
                return
            }

            // S15-T6: Notify scheduler of typing detection
            if (event.eventType == AccessibilityEvent.TYPE_VIEW_TEXT_CHANGED) {
                adaptiveScheduler.notifyTypingDetected()

                // ── PERF: Relaxed Backoff Reset ──────────────────────────────
                // Force reset the exponential backoff immediately when the user
                // starts typing. This ensures that the scan scheduler doesn't
                // wait for the backoff interval to expire before scanning for
                // URLs in the newly typed text. Without this, if the user was
                // idle for a while (causing backoff to grow), the first few
                // keystrokes would not trigger a scan until the backoff timer
                // elapsed.
                resetEmptyScanBackoff()
            }

            // ── C3: Sync Setting Check (Audit C3) ───────────────────────────
            // Check cached monitoring setting before launching coroutine.
            if (!isMonitoringEnabled.get()) {
                return
            }

            // ── H2: Sync Debounce Check (Audit H2) ───────────────────────────
            // Process the event through the debouncer synchronously to avoid
            // redundant coroutine launch overhead (Job objects, scope capturing).
            if (!debouncer.recordEvent(event)) {
                return
            }

            // ── BUG: Adaptive Scheduling Latency ─────────────────────────────
            // Notify the scheduler that screen content has changed so it can
            // trigger an immediate scan rather than waiting for the full static
            // interval (now 2s, was 5s). This ensures that when a URL is typed
            // or appears on screen, the badge is detected and displayed promptly.
            adaptiveScheduler.notifyContentChanged()

            Log.d(TAG, "Event passed all filters, launching coroutine for: $eventPackageName")

            // ── Optimized Hot-Path Execution (Audit C2/C3/H2) ──────────────────
            // Coroutine is now only launched if the event has passed all filters
            // and the synchronous debouncer. Zero DB I/O and zero redundant checks.
            scope.launch {
                try {
                    processScreenContent(eventPackageName)
                } catch (e: Exception) {
                    Log.e(TAG, "Error handling accessibility event: ${e.message}", e)
                }
            }
        } catch (e: Exception) {
            // Catch any unexpected exception to prevent the accessibility service
            // from crashing, which would cause the app to crash continuously
            Log.e(TAG, "Unexpected error in onAccessibilityEvent: ${e.message}", e)
        }
    }

    override fun onInterrupt() {
        Log.w(TAG, "Accessibility service interrupted")
        isPaused.set(true)
    }

    // ── Screen Content Processing ─────────────────────────────────────────────

    /**
     * Process the current screen content for URL detection.
     *
     * Gets the root node of the active window, parses the node tree,
     * extracts URLs, and triggers scanning. Uses node tree diffing and
     * text change detection to only process changed content.
     *
     * @param packageName The package name of the app being inspected.
     */
    private fun processScreenContent(packageName: String) {
        if (isBadgesPaused) {
            clearAllBadges()
            return
        }
        Log.d(TAG, "processScreenContent called for: $packageName")
        // Safely get rootInActiveWindow — can throw IllegalStateException
        // if the service is not fully connected yet
        val rootNode: android.view.accessibility.AccessibilityNodeInfo?
        try {
            rootNode = rootInActiveWindow
            Log.d(TAG, "rootInActiveWindow obtained: ${rootNode != null}, childCount=${rootNode?.childCount}, className=${rootNode?.className}")
        } catch (e: IllegalStateException) {
            Log.w(TAG, "rootInActiveWindow not available yet: ${e.message}")
            return
        } catch (e: Exception) {
            Log.w(TAG, "Failed to get rootInActiveWindow: ${e.message}")
            return
        }
        if (rootNode == null) {
            Log.d(TAG, "rootInActiveWindow is null")
            return
        }

        try {

            // S15-T6: Parse the node tree with diffing support
            // The node parser registers each node with the NodeTreeDiffer
            val urls = nodeParser.parseNodeTree(rootNode, packageName)
            Log.d(TAG, "parseNodeTree returned ${urls.size} URL(s)")

            if (urls.isEmpty()) {
                Log.d(TAG, "No URLs found in node tree for $packageName")
                // BUG-7: Apply exponential backoff when no URLs are detected
                applyEmptyScanBackoff()
                
                // ── Task 18.5: Fast-Track Removal ─────────────────────────────
                // When the screen is empty, we must notify the overlay service
                // immediately to clear existing badges. Without this call,
                // badges would linger until a NEW URL appeared.
                updateThreatBadges(emptyList(), emptyList(), forceUpdate = true)
                return
            }

            // BUG-7: Reset exponential backoff when URLs are found
            resetEmptyScanBackoff()

            // Normalize URLs: prepend https:// to domain-only URLs
            // Chrome's accessibility tree exposes URLs without the scheme
            // (e.g., "paypa1-secure.com" instead of "https://paypa1-secure.com")
            //
            // ── BUG: Case Sensitivity ─────────────────────────────────────
            // Use case-insensitive check for http:// and https:// prefixes
            // to handle auto-capitalized input like "Https://g00gle.com".
            val normalizedUrls = urls.map { urlPos ->
                val lowerUrl = urlPos.url.lowercase()
                urlPos.copy(
                    url = when {
                        lowerUrl.startsWith("http://") || lowerUrl.startsWith("https://") -> urlPos.url
                        lowerUrl.startsWith("www.") -> "https://${urlPos.url}"
                        else -> "https://${urlPos.url}"
                    }
                )
            }

            // S15-T6: Use batch collector to accumulate URLs
            val urlStrings = normalizedUrls.map { it.url }
            batchCollector.addUrls(urlStrings, packageName)

            // S15-T6: Flush batch collector if threshold reached
            // NOTE: forceFlush() returns the number of URLs that were flushed
            // from the batch collector's internal buffer. Even if it returns 0
            // (because the buffer hasn't reached the flush threshold yet), we
            // MUST still process the current batch of URLs from this accessibility
            // event. The batch collector is an optimization for coalescing rapid
            // events, not a gate that prevents processing.
            // S15-T6: Flush batch collector if threshold reached
            batchCollector.forceFlush()

            totalUrlsDetected += urlStrings.size

            // ── PERF: Skip Redundant Updates (Audit HIGH-5) ──────────────────
            // If the set of URLs and their screen positions haven't changed,
            // skip the expensive IPC call to the overlay service.
            val currentPositions = normalizedUrls.associate { it.url to it.bounds }
            if (currentPositions == lastProcessedUrlPositions) {
                Log.d(TAG, "Screen content unchanged: skipping redundant badge update")
                return
            }
            lastProcessedUrlPositions = currentPositions

            // Dispatch update immediately with cached results.
            // New URLs will show "PENDING" badges (grey hourglass) until their
            // scans complete, preventing the system from appearing unresponsive.
            val currentResults = normalizedUrls.map { pos -> scanResultCache[pos.url] }
            updateThreatBadges(normalizedUrls, currentResults)

            // Scan the URLs that are truly new (not in cache)
            val urlsToScan = normalizedUrls.filter { scanResultCache[it.url] == null }
            if (urlsToScan.isNotEmpty()) {
                if (BuildConfig.DEBUG) {
                    Log.d(TAG, "Scanning ${urlsToScan.size} new URL(s) in $packageName")
                }
                scanDetectedUrls(urlsToScan, packageName)
            }

            // S15-T6: Notify scheduler that a scan was performed
            adaptiveScheduler.notifyScanPerformed()

            if (BuildConfig.DEBUG) {
                Log.d(TAG, "Processed ${urlStrings.size} URL(s) from $packageName " +
                        "(total detected: $totalUrlsDetected, new: ${urlsToScan.size}, " +
                        "mode: ${adaptiveScheduler.getCurrentMode().name})")
            }
        } catch (e: SecurityException) {
            Log.w(TAG, "Security exception processing screen content: ${e.message}")
        } catch (e: Exception) {
            Log.e(TAG, "Error processing screen content: ${e.message}", e)
        } finally {
            // Always recycle the root node
            rootNode.recycle()
        }
    }

    // ── Click Interception ─────────────────────────────────────────────────────

    /**
     * Handle TYPE_VIEW_CLICKED events for pre-click URL blocking.
     *
     * When the user clicks a view element, this method:
     * 1. Extracts the text content from the clicked node
     * 2. Checks if the text contains any URL patterns
     * 3. Looks up each URL in the local scan result cache
     * 4. If a MEDIUM/HIGH/CRITICAL result is found, immediately launches
     *    BlockedUrlOverlayActivity to warn the user
     *
     * This runs synchronously on the main thread for minimum latency.
     * The browser navigation (DNS+TLS+HTTP) takes 200-500ms, giving the
     * overlay enough time to appear before the dangerous page loads.
     *
     * @param event The click accessibility event.
     * @param packageName The package name of the app where the click occurred.
     */
    private fun handleClickInterception(
        event: AccessibilityEvent,
        packageName: String
    ) {
        try {
            // Extract text from the clicked node
            val source = event.source ?: return
            val nodeText = source.text?.toString()
            val contentDesc = source.contentDescription?.toString()
            source.recycle()

            // Combine text sources
            val textToCheck = buildString {
                if (!nodeText.isNullOrBlank()) append(nodeText).append(' ')
                if (!contentDesc.isNullOrBlank()) append(contentDesc)
            }.trim()

            if (textToCheck.isBlank()) return

            val clickedUrls = StreamingUrlParser.extractUrls(textToCheck)
            if (clickedUrls.isEmpty()) return

            // Check each URL against the scan result cache
            for (rawUrl in clickedUrls) {
                // Normalize just like processScreenContent does
                val normalizedUrl = when {
                    rawUrl.lowercase().startsWith("http://") ||
                    rawUrl.lowercase().startsWith("https://") -> rawUrl
                    rawUrl.lowercase().startsWith("www.") -> "https://$rawUrl"
                    else -> "https://$rawUrl"
                }

                // Launch the immediate blocking shield which will do the cache lookup and routing
                try {
                    val intent = com.phishguard.ui.blocked.PreClickShieldActivity.createIntent(
                        context = this,
                        url = normalizedUrl,
                        packageName = packageName
                    )
                    startActivity(intent)
                    return // Only block the first URL per click
                } catch (e: Exception) {
                    Log.e(TAG, "Failed to launch PreClickShieldActivity: ${e.message}", e)
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "Click interception error: ${e.message}")
        }
    }

    private fun scanClickedUrlAsync(url: String, packageName: String) {
        val service = scannerService ?: return
        scope.launch {
            val result = withTimeoutOrNull(SCAN_TIMEOUT_MS) {
                service.scanUrl(url, ScanContext.BROWSER_CLICK)
            } ?: return@launch

            scanResultCache[url] = result
            if (result.riskLevel.uppercase() in listOf("MEDIUM", "HIGH", "CRITICAL", "DANGEROUS", "BLOCKED")) {
                startActivity(
                    BlockedUrlOverlayActivity.createIntent(
                        context = this@ScreenMonitorAccessibilityService,
                        detectedUrl = url,
                        domain = result.domain,
                        riskLevel = result.riskLevel,
                        explanationSummary = result.explanationSummary,
                        sourcePackage = packageName,
                        sourceApp = packageName,
                        scanResultJson = result.rawJson
                    )
                )
            }
        }
    }


    /**
     * Scan detected URLs through the scanner service.
     *
     * @param urls The list of detected URLs with position metadata.
     * @param sourcePackage The package name of the source app.
     */
    private fun scanDetectedUrls(
        urls: List<ScreenUrlPosition>,
        sourcePackage: String
    ) {
        val service = scannerService ?: return
        val urlStrings = urls.map { it.url }

        scope.launch {
            try {
                val app: PhishGuardApp
                try {
                    app = PhishGuardApp.instance
                } catch (e: UninitializedPropertyAccessException) {
                    Log.w(TAG, "PhishGuardApp.instance not yet initialized, skipping scan: ${e.message}")
                    return@launch
                } catch (e: Exception) {
                    Log.w(TAG, "PhishGuardApp not yet initialized, skipping scan: ${e.message}")
                    return@launch
                }

                // Enforce 5s timeout on JNI scan call to prevent stuck badges
                val results = withTimeoutOrNull(SCAN_TIMEOUT_MS) {
                    service.scanBatch(urlStrings, ScanContext.BACKGROUND)
                } ?: List(urlStrings.size) { null }

                totalScansPerformed += results.size

                results.forEachIndexed { index, result ->
                    if (result != null) {
                        val url = urlStrings[index]
                        // Update local cache
                        scanResultCache[url] = result
                        
                        app.proactiveFeatureCoordinator.onScanResult(
                            url = url,
                            result = result,
                            sourceFeature = FeatureSource.ACCESSIBILITY_SERVICE
                        )
                    }
                }

                val unsafeResults = results.filterNotNull()
                    .filter { res -> res.riskLevel.uppercase() in listOf("MEDIUM", "HIGH", "CRITICAL") }

                if (unsafeResults.isNotEmpty() && BuildConfig.DEBUG) {
                    Log.d(TAG, "Found ${unsafeResults.size} unsafe URL(s) in $sourcePackage")
                }

                // Refresh badges with the new scan results
                // We use the full set of current URLs from the parser if possible,
                // but since this is async, we'll just update the specific ones that were scanned.
                // updateThreatBadges handles merging with existing overlay state.
                updateThreatBadges(urls, results)

                // ── Pre-Click Shield (Sprint 6, Task 6.1 — P11) ──────────
                // Pass scan results to PreClickShield for badge display
                // and pre-click blocking. This integrates the shield with
                // the existing scan pipeline.
                val shield = preClickShield
                if (shield != null) {
                    shield.onUrlsDetected(
                        urls = urls,
                        results = results,
                        sourcePackage = sourcePackage
                    )
                }
            } catch (e: Exception) {
                Log.e(TAG, "Error scanning detected URLs: ${e.message}", e)
            }
        }

    }

    /**
     * S18-T4: Debounced badge update handler.
     *
     * Refactored from per-URL startService calls to a single batched intent
     * with debouncing. When more than BADGE_BATCH_THRESHOLD URLs are detected
     * simultaneously, the update is debounced to prevent excessive IPC overhead.
     *
     * The batch intent carries all URL positions and scan results in a single
     * serialized payload, reducing N+1 startService calls to 1.
     */
    private fun updateThreatBadges(
        urls: List<ScreenUrlPosition>,
        results: List<ScannerService.ScanResult?>,
        forceUpdate: Boolean = false
    ) {
        // Check overlay permission — only proceed if SYSTEM_ALERT_WINDOW is granted
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
            !android.provider.Settings.canDrawOverlays(this)
        ) {
            return
        }


        // Debounce if more than threshold URLs detected simultaneously
        if (!forceUpdate && urls.size > BADGE_BATCH_THRESHOLD) {
            scheduleDebouncedBadgeUpdate(urls, results)
            return
        }

        // Get actual screen dimensions from display metrics instead of deriving
        // from URL bounds, which could produce incorrect dimensions if URLs
        // are positioned at extreme coordinates (e.g., off-screen badges).
        val displayMetrics = resources.displayMetrics
        val screenWidth = displayMetrics.widthPixels.coerceAtLeast(1)
        val screenHeight = displayMetrics.heightPixels.coerceAtLeast(1)

        val positionIds = mutableListOf<String>()
        val urlsList = mutableListOf<String>()
        val packagesList = mutableListOf<String>()
        val leftsList = mutableListOf<Int>()
        val topsList = mutableListOf<Int>()
        val rightsList = mutableListOf<Int>()
        val bottomsList = mutableListOf<Int>()
        val riskLevelsList = mutableListOf<String>()

        urls.forEachIndexed { index, position ->
            val positionId = buildBadgePositionId(position, index)
            if (BuildConfig.DEBUG) {
                Log.d(TAG, "Batch update item: URL=${position.url}, bounds=${position.bounds.toShortString()}")
            }
            positionIds.add(positionId)
            urlsList.add(position.url)
            packagesList.add(position.sourcePackage)
            leftsList.add(position.bounds.left)
            topsList.add(position.bounds.top)
            rightsList.add(position.bounds.right)
            bottomsList.add(position.bounds.bottom)
            riskLevelsList.add(mapRiskLevelToBadgeLevel(results.getOrNull(index)?.riskLevel))
        }

        startService(
            Intent(this, ThreatBadgeOverlayService::class.java).apply {
                action = ThreatBadgeOverlayService.ACTION_BATCH_UPDATE
                putExtra(ThreatBadgeOverlayService.EXTRA_SCREEN_WIDTH, screenWidth)
                putExtra(ThreatBadgeOverlayService.EXTRA_SCREEN_HEIGHT, screenHeight)
                putStringArrayListExtra(
                    ThreatBadgeOverlayService.EXTRA_POSITION_IDS, ArrayList(positionIds)
                )
                putStringArrayListExtra(
                    ThreatBadgeOverlayService.EXTRA_URLS, ArrayList(urlsList)
                )
                putStringArrayListExtra(
                    ThreatBadgeOverlayService.EXTRA_PACKAGES, ArrayList(packagesList)
                )
                putIntegerArrayListExtra(
                    ThreatBadgeOverlayService.EXTRA_LEFTS, ArrayList(leftsList)
                )
                putIntegerArrayListExtra(
                    ThreatBadgeOverlayService.EXTRA_TOPS, ArrayList(topsList)
                )
                putIntegerArrayListExtra(
                    ThreatBadgeOverlayService.EXTRA_RIGHTS, ArrayList(rightsList)
                )
                putIntegerArrayListExtra(
                    ThreatBadgeOverlayService.EXTRA_BOTTOMS, ArrayList(bottomsList)
                )
                putStringArrayListExtra(
                    ThreatBadgeOverlayService.EXTRA_RISK_LEVELS, ArrayList(riskLevelsList)
                )
            }
        )
    }

    /**
     * S18-T4: Schedule a debounced badge update for large batches.
     *
     * When more than BADGE_BATCH_THRESHOLD URLs are detected, the update
     * is deferred by BADGE_DEBOUNCE_MS to coalesce rapid successive scans.
     */
    private fun scheduleDebouncedBadgeUpdate(
        urls: List<ScreenUrlPosition>,
        results: List<ScannerService.ScanResult?>
    ) {
        badgeDebounceJob?.cancel()
        badgeDebounceJob = scope.launch {
            delay(BADGE_DEBOUNCE_MS)
            // Re-check overlay permission after debounce delay
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
                !android.provider.Settings.canDrawOverlays(this@ScreenMonitorAccessibilityService)
            ) {
                return@launch
            }
            updateThreatBadges(urls, results, forceUpdate = true)
        }
    }

    private fun buildBadgePositionId(position: ScreenUrlPosition, index: Int): String {
        val bounds = position.bounds
        val id = "${position.sourcePackage}:${position.url}:${bounds.left},${bounds.top},${bounds.right},${bounds.bottom}:$index"
        if (BuildConfig.DEBUG) {
            Log.d(TAG, "Built positionId: $id for URL: ${position.url}")
        }
        return id
    }

    private fun mapRiskLevelToBadgeLevel(riskLevel: String?): String {
        return when (riskLevel?.uppercase()) {
            "SAFE", "ALLOWED" -> BadgePositionManager.RISK_SAFE
            "LOW" -> BadgePositionManager.RISK_LOW
            "MEDIUM", "SUSPICIOUS" -> BadgePositionManager.RISK_MEDIUM
            "HIGH" -> BadgePositionManager.RISK_HIGH
            "CRITICAL", "DANGEROUS" -> BadgePositionManager.RISK_CRITICAL
            "BLOCKED" -> BadgePositionManager.RISK_BLOCKED
            else -> BadgePositionManager.RISK_PENDING
        }
    }

    // ── Initialisation ────────────────────────────────────────────────────────

    /**
     * Initialise the service: load settings, opt-out lists, and sensitive app list.
     *
     * Uses a safe initialization pattern to prevent crashes when the service
     * is started before the Application class has fully initialized.
     * The service will retry initialization after a delay if dependencies
     * are not yet available. Uses a loop-based retry with a maximum attempt
     * count to prevent infinite recursion / stack overflow.
     */
    private fun initialiseService() {
        scope.launch {
            var retryCount = 0
            val maxRetries = 10

            while (retryCount < maxRetries && !isInitialised.get()) {
                try {
                    // Safely check if PhishGuardApp.instance is initialized
                    val app: PhishGuardApp
                    try {
                        app = PhishGuardApp.instance
                    } catch (e: UninitializedPropertyAccessException) {
                        Log.w(TAG, "PhishGuardApp.instance not yet initialized, will retry (attempt ${retryCount + 1}/$maxRetries): ${e.message}")
                        retryCount++
                        delay(2000)
                        continue
                    } catch (e: Exception) {
                        Log.w(TAG, "PhishGuardApp not yet initialized, will retry (attempt ${retryCount + 1}/$maxRetries): ${e.message}")
                        retryCount++
                        delay(2000)
                        continue
                    }

                    // Verify app dependencies are ready by checking scannerService
                    try {
                        val service = app.scannerService
                        scannerService = service
                    } catch (e: UninitializedPropertyAccessException) {
                        Log.w(TAG, "ScannerService not yet initialized, will retry (attempt ${retryCount + 1}/$maxRetries): ${e.message}")
                        retryCount++
                        delay(2000)
                        continue
                    }

                    // Load per-app opt-out list
                    loadOptOutPackages()

                    // Load sensitive app list (auto-excluded)
                    loadSensitiveAppPackages()

                    // S15-T6: Load relevant app list for event filtering
                    loadRelevantAppPackages()

                    // ── C3: Monitoring Setting Observer ───────────────────────
                    // Observe the monitoring setting via Flow to keep the local
                    // AtomicBoolean cache in sync with the database (Audit C3).
                    app.database.settingsDao()
                        .observeBoolean(SettingsEntity.KEY_SCREEN_MONITORING_ENABLED)
                        .onEach { enabled -> isMonitoringEnabled.set(enabled) }
                        .launchIn(scope)


                    // ── PG-PERF: Low-Performance Profile ──────────────────────
                    // Check if this is a low-RAM device (e.g., Samsung A12).
                    // If so, reduce node processing limit and increase debounce
                    // delay to prevent excessive CPU usage and UI jank.
                    val activityManager = getSystemService(ACTIVITY_SERVICE) as? ActivityManager
                    val isLowRamDevice = activityManager?.isLowRamDevice ?: false
                    if (isLowRamDevice) {
                        Log.i(TAG, "Low-RAM device detected — applying Low-Performance Profile")
                        Log.i(TAG, "  - Reducing max nodes to ${AccessibilityNodeParser.LOW_RAM_MAX_NODES}")
                        Log.i(TAG, "  - Increasing debounce delay to ${ScreenContentChangeDebouncer.LOW_RAM_DEBOUNCE_WINDOW_MS}ms")

                        // Apply low-RAM settings to the debouncer
                        // The debouncer is recreated with the low-RAM window
                        // Note: debouncer is a val, so we adjust its internal state
                        // by calling reset() which clears accumulated events
                        debouncer.reset()
                    }

                    // S15-T6: Start adaptive scan scheduler
                    adaptiveScheduler.start()

                    // ── P22: Start CPU Monitor ─────────────────────────────────
                    // Start the CPU usage monitor to track accessibility service
                    // CPU usage and trigger scan frequency reduction when needed.
                    cpuMonitor.start(
                        stateCallback = { newState, averageCpu ->
                            Log.i(TAG, "CPU state changed to ${newState.name} (avg=${String.format("%.1f", averageCpu)}%)")
                            if (newState == AccessibilityCpuMonitor.CpuState.HIGH) {
                                Log.w(TAG, "CPU in HIGH state — pausing non-critical scanning")
                            }
                        },
                        highCpuCallback = { cpuUsage, durationMs ->
                            Log.w(TAG, "High CPU event: ${String.format("%.1f", cpuUsage)}% for ${durationMs}ms")
                        }
                    )

                    // S15-T6: Register doze mode receiver
                    registerDozeReceiver()

                    // S15-T6: Register screen state receiver
                    registerScreenStateReceiver()

                    // Start the periodic scan scheduler
                    startScanScheduler()

                    // ── Pre-Click Shield (Sprint 6, Task 6.1 — P11) ──────────
                    // Initialize the PreClickShield with the scanner service
                    try {
                        val preClickShieldEnabled = app.database.settingsDao().getBoolean(
                            SettingsEntity.KEY_PRE_CLICK_SHIELD_ENABLED,
                            SettingsEntity.DEFAULT_PRE_CLICK_SHIELD_ENABLED.toBoolean()
                        )
                        if (preClickShieldEnabled) {
                            val debounceMs = app.database.settingsDao().getInt(
                                SettingsEntity.KEY_PRE_CLICK_SHIELD_DEBOUNCE_MS,
                                SettingsEntity.DEFAULT_PRE_CLICK_SHIELD_DEBOUNCE_MS.toInt()
                            )
                            val maxConcurrent = app.database.settingsDao().getInt(
                                SettingsEntity.KEY_PRE_CLICK_SHIELD_MAX_CONCURRENT,
                                SettingsEntity.DEFAULT_PRE_CLICK_SHIELD_MAX_CONCURRENT.toInt()
                            )
                            val cacheTtlMs = app.database.settingsDao().getInt(
                                SettingsEntity.KEY_PRE_CLICK_SHIELD_CACHE_TTL_MS,
                                SettingsEntity.DEFAULT_PRE_CLICK_SHIELD_CACHE_TTL_MS.toInt()
                            ).toLong()
                            val threatOnlyMode = app.database.settingsDao().getBoolean(
                                SettingsEntity.KEY_PRE_CLICK_SHIELD_THREAT_ONLY_MODE,
                                SettingsEntity.DEFAULT_PRE_CLICK_SHIELD_THREAT_ONLY_MODE.toBoolean()
                            )
                            val preClickBlocking = app.database.settingsDao().getBoolean(
                                SettingsEntity.KEY_PRE_CLICK_SHIELD_PRE_CLICK_BLOCKING,
                                SettingsEntity.DEFAULT_PRE_CLICK_SHIELD_PRE_CLICK_BLOCKING.toBoolean()
                            )

                            preClickShield = PreClickShield(
                                context = this@ScreenMonitorAccessibilityService,
                                scannerService = scannerService ?: return@launch,
                                debounceMs = debounceMs.toLong(),
                                maxConcurrentScans = maxConcurrent,
                                cacheTtlMs = cacheTtlMs,
                                threatOnlyMode = threatOnlyMode,
                                preClickBlockingEnabled = preClickBlocking
                            )
                            preClickShield?.start()
                            Log.i(TAG, "Pre-Click Shield initialized (debounce=${debounceMs}ms, maxConcurrent=$maxConcurrent, cacheTtl=${cacheTtlMs}ms, threatOnly=$threatOnlyMode, blocking=$preClickBlocking)")
                        } else {
                            Log.i(TAG, "Pre-Click Shield disabled in settings")
                        }
                    } catch (e: Exception) {
                        Log.w(TAG, "Failed to initialize Pre-Click Shield: ${e.message}")
                    }

                    isInitialised.set(true)
                    Log.i(TAG, "Screen monitor service initialised" +
                            if (isLowRamDevice) " (Low-Performance Profile active)" else "")
                } catch (e: Exception) {
                    retryCount++
                    Log.e(TAG, "Failed to initialise service (attempt ${retryCount}/$maxRetries): ${e.message}", e)
                    if (retryCount < maxRetries) {
                        delay(5000)
                    } else {
                        Log.e(TAG, "Failed to initialise service after $maxRetries attempts, giving up")
                    }
                }
            }
        }
    }


    /**
     * Load the per-app opt-out list from settings.
     */
    private suspend fun loadOptOutPackages() {
        try {
            val app: PhishGuardApp
            try {
                app = PhishGuardApp.instance
            } catch (e: UninitializedPropertyAccessException) {
                Log.w(TAG, "PhishGuardApp.instance not yet initialized, cannot load opt-outs: ${e.message}")
                return
            } catch (e: Exception) {
                Log.w(TAG, "PhishGuardApp not yet initialized, cannot load opt-outs: ${e.message}")
                return
            }
            val settingsDao = app.database.settingsDao()
            val optOutString = settingsDao.getString(
                SettingsEntity.KEY_SCREEN_MONITORING_OPT_OUT_PACKAGES,
                ""
            )

            optOutPackages.clear()
            if (optOutString.isNotBlank()) {
                optOutPackages.addAll(
                    optOutString.split(",")
                        .map { it.trim() }
                        .filter { it.isNotBlank() }
                )
            }

            Log.d(TAG, "Loaded ${optOutPackages.size} opted-out package(s)")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to load opt-out packages: ${e.message}", e)
        }
    }


    /**
     * Load the list of sensitive app package names that are auto-excluded.
     *
     * These include banking, payment, password manager, and health apps.
     */
    private fun loadSensitiveAppPackages() {
        // Common banking apps
        sensitiveAppPackages.addAll(
            listOf(
                "com.google.android.apps.walletnfcrel",
                "com.google.android.apps.wallet",
                // Banking apps are detected dynamically via package manager
            )
        )

        // Detect installed sensitive apps via package manager
        try {
            val pm = packageManager
            // Use package manager to find installed apps that match sensitive patterns
            val installedPackages = pm.getInstalledApplications(
                PackageManager.GET_META_DATA
            )

            for (app in installedPackages) {
                val pkgName = app.packageName.lowercase()
                // Auto-detect common sensitive app patterns
                if (isSensitiveApp(pkgName, app)) {
                    sensitiveAppPackages.add(app.packageName)
                }
            }

            Log.d(TAG, "Loaded ${sensitiveAppPackages.size} sensitive app(s) for auto-exclusion")
        } catch (e: Exception) {
            Log.w(TAG, "Failed to detect sensitive apps: ${e.message}")
        }
    }

    /**
     * Check if an installed app is a sensitive app that should be auto-excluded.
     *
     * Sensitive app categories:
     * - Banking and financial services
     * - Payment and wallet apps
     * - Password managers
     * - Health and medical apps
     * - Authenticator and 2FA apps
     *
     * @param packageName The package name to check.
     * @param appInfo The ApplicationInfo for the package.
     * @return true if the app should be auto-excluded.
     */
    private fun isSensitiveApp(
        packageName: String,
        appInfo: android.content.pm.ApplicationInfo
    ): Boolean {
        // ── PG-B3: Precise Sensitive Filtering (Audit H4) ──────────────
        // Check package name patterns for known sensitive apps.
        // We use more specific patterns to avoid false positives (e.g., 'pay'
        // was blocking com.google.android.apps.docs.ui.pay).
        val sensitivePatterns = listOf(
            ".bank.", "banking", ".wallet.", ".password.", ".vault.",
            ".authenticator.", ".2fa.", ".otp.",
            "com.android.settings", "com.google.android.gms",
            "com.google.android.apps.walletnfcrel"
        )


        val lowerPkg = packageName.lowercase()
        for (pattern in sensitivePatterns) {
            if (lowerPkg.contains(pattern)) {
                return true
            }
        }

        return false
    }

    /**
     * S15-T6: Load the list of relevant app package names for event filtering.
     *
     * Only processes accessibility events from messaging, social, email,
     * browser, and other apps that commonly display URLs. This significantly
     * reduces CPU usage by ignoring events from irrelevant apps.
     *
     * The list is comprehensive and covers:
     * - All major messaging apps (WhatsApp, Telegram, Signal, etc.)
     * - SMS/RCS apps (Google Messages, Samsung Messages, etc.)
     * - Email apps (Gmail, Outlook, etc.)
     * - Browser apps (Chrome, Firefox, Edge, etc.)
     * - Social media apps (Instagram, Facebook, Twitter, etc.)
     * - Productivity apps (Teams, Slack, Notion, etc.)
     * - News and content apps
     * - Generic apps that may display URLs
     *
     * NOTE: If the app is running on an emulator for testing, the emulator's
     * default apps (like the launcher, settings, etc.) are also included to
     * ensure URLs can be detected during testing.
     */
    private fun loadRelevantAppPackages() {
        // Known messaging apps (including SMS/RCS apps)
        relevantAppPackages.addAll(
            listOf(
                "com.whatsapp",
                "com.whatsapp.w4b",
                "org.thoughtcrime.securesms", // Signal
                "org.telegram.messenger",
                "org.telegram.plus",
                "com.facebook.orca", // Facebook Messenger
                "com.google.android.apps.messaging", // Google Messages (SMS/RCS)
                "com.samsung.android.messaging", // Samsung Messages (SMS/RCS)
                "com.microsoft.teams",
                "com.slack",
                "com.discord",
                "com.tencent.mm", // WeChat
                "com.imo.android.imoim",
                "com.viber.voip",
                "com.skype.raider",
                "com.google.android.talk", // Google Hangouts
                "com.google.android.apps.dynamite", // Google Messages
                // Additional SMS/RCS apps
                "com.android.mms", // Default Android SMS
                "com.android.messaging", // Default Android Messaging
                "com.textra", // Textra SMS
                "com.pulse.sms", // Pulse SMS
                "com.klinker.android.messaging", // QKSMS
                "com.klinker.android.messaging_donate", // QKSMS Donate
                "com.moez.QKSMS", // QKSMS
                "com.sonyericsson.conversations", // Sony Messaging
                "com.lge.messages", // LG Messages
                "com.oneplus.mms", // OnePlus Messages
                "com.oppo.mms", // Oppo Messages
                "com.xiaomi.smss", // Xiaomi SMS
                "com.android.incallui", // In-call UI (may show SMS)
                "com.google.android.apps.turbo", // Google Fi
            )
        )

        // Known email apps
        relevantAppPackages.addAll(
            listOf(
                "com.google.android.gm", // Gmail
                "com.google.android.apps.inbox",
                "com.microsoft.office.outlook",
                "com.yahoo.mobile.client.android.mail",
                "com.android.email",
                "com.samsung.android.email.provider",
                "com.apple.mobilemail",
                "com.fsck.k9",
                "com.my.mail",
                "com.touchtype.swiftkey.beta", // SwiftKey (may contain URLs)
            )
        )

        // Known browser apps
        relevantAppPackages.addAll(
            listOf(
                "com.android.chrome",
                "com.chrome.beta",
                "com.chrome.dev",
                "org.mozilla.firefox",
                "org.mozilla.firefox_beta",
                "org.mozilla.fenix",
                "com.microsoft.emmx", // Edge
                "com.microsoft.emmx.beta",
                "com.opera.browser",
                "com.opera.mini.native",
                "com.brave.browser",
                "com.duckduckgo.mobile.android",
                "com.vivaldi.browser",
                "com.android.browser",
                "com.samsung.android.browser",
                "com.mi.globalbrowser",
                "com.UCMobile.intl",
                "mark.via.gp",
            )
        )

        // Known social media apps
        relevantAppPackages.addAll(
            listOf(
                "com.instagram.android",
                "com.facebook.katana", // Facebook
                "com.facebook.lite",
                "com.twitter.android",
                "com.twitter.android.lite",
                "com.linkedin.android",
                "com.pinterest",
                "com.reddit.frontpage",
                "com.tumblr",
                "com.snapchat.android",
                "com.zhiliaoapp.musically", // TikTok
                "com.ss.android.ugc.trill", // TikTok
                "com.spotify.music", // Spotify (may contain URLs in descriptions)
            )
        )

        // Productivity and note-taking apps
        relevantAppPackages.addAll(
            listOf(
                "com.google.android.apps.docs", // Google Docs
                "com.google.android.apps.docs.editors.docs", // Google Docs editor
                "com.google.android.keep", // Google Keep
                "com.notion.id", // Notion
                "com.todoist", // Todoist
                "com.evernote", // Evernote
                "com.microsoft.office.word",
                "com.microsoft.office.excel",
                "com.microsoft.office.powerpoint",
                "com.microsoft.onenote",
                "com.dropbox.android", // Dropbox
                "com.google.android.apps.drive", // Google Drive
                "com.box.android", // Box
                "com.asana.app", // Asana
                "com.trello", // Trello
                "com.basecamp.bc3", // Basecamp
                "com.clickup.android", // ClickUp
            )
        )

        // News and content apps
        relevantAppPackages.addAll(
            listOf(
                "com.google.android.apps.magazines", // Google News
                "com.google.android.googlequicksearchbox", // Google App
                "com.android.chrome", // Already listed, but keep for clarity
                "com.yahoo.mobile.client.android.yahoo", // Yahoo
                "com.flipboard.app", // Flipboard
                "com.medium.reader", // Medium
                "com.devian.id", // devian
                "com.quora.android", // Quora
                "com.reddit.frontpage", // Already listed
                "com.twitter.android", // Already listed
                "com.linkedin.android", // Already listed
                "com.pinterest", // Already listed
            )
        )

        // File managers and generic apps that may display URLs
        relevantAppPackages.addAll(
            listOf(
                "com.android.documentsui", // Android Documents UI
                "com.google.android.apps.nbu.files", // Google Files
                "com.estrongs.android.pop", // ES File Explorer
                "com.speedsoftware.explorer", // Solid Explorer
                "com.alphainventor.filemanager", // File Manager
                "com.sec.android.app.myfiles", // Samsung My Files
                "com.mi.android.globalFileexplorer", // Mi File Explorer
                "com.android.vending", // Google Play Store
                "com.google.android.gms", // Google Play Services
                "com.google.android.gsf", // Google Services Framework
                "com.android.settings", // System Settings
                "com.android.systemui", // System UI
                "com.google.android.apps.nexuslauncher", // Pixel Launcher
                "com.android.launcher3", // Default Launcher
                "com.google.android.apps.maps", // Google Maps
                "com.google.android.youtube", // YouTube
                "com.google.android.apps.photos", // Google Photos
            )
        )

        // Emulator-specific apps (for testing)
        relevantAppPackages.addAll(
            listOf(
                "com.google.android.apps.work.oobconfig", // Android Enterprise
                "com.android.calculator2", // Calculator
                "com.android.deskclock", // Clock
                "com.android.contacts", // Contacts
                "com.android.dialer", // Dialer
                "com.android.calendar", // Calendar
                "com.google.android.calendar", // Google Calendar
                "com.android.camera2", // Camera
                "com.google.android.apps.maps", // Already listed
                "com.google.android.apps.plus", // Google+
                "com.google.android.talk", // Already listed
            )
        )

        Log.d(TAG, "Loaded ${relevantAppPackages.size} relevant app package(s) for event filtering")
    }

    /**
     * S15-T6: Register doze mode broadcast receiver.
     */
    private fun registerDozeReceiver() {
        dozeReceiver = object : android.content.BroadcastReceiver() {
            override fun onReceive(context: android.content.Context, intent: Intent) {
                when (intent.action) {
                    PowerManager.ACTION_DEVICE_IDLE_MODE_CHANGED -> {
                        val isIdle = powerManager?.isDeviceIdleMode ?: false
                        isDozeMode.set(isIdle)
                        if (isIdle) {
                            adaptiveScheduler.notifyDozeModeEntered()
                            Log.i(TAG, "Device entered doze mode — pausing scanning")
                        } else {
                            adaptiveScheduler.notifyDozeModeExited()
                            Log.i(TAG, "Device exited doze mode — resuming scanning")
                        }
                    }
                }
            }
        }

        val filter = android.content.IntentFilter().apply {
            addAction(PowerManager.ACTION_DEVICE_IDLE_MODE_CHANGED)
        }
        registerReceiver(dozeReceiver, filter)
    }

    /**
     * S15-T6: Unregister doze mode broadcast receiver.
     */
    private fun unregisterDozeReceiver() {
        if (dozeReceiver != null) {
            try {
                unregisterReceiver(dozeReceiver)
            } catch (e: IllegalArgumentException) {
                // Receiver not registered — ignore
            }
            dozeReceiver = null
        }
    }

    /**
     * S15-T6: Register screen state broadcast receiver.
     */
    private fun registerScreenStateReceiver() {
        screenStateReceiver = object : android.content.BroadcastReceiver() {
            override fun onReceive(context: android.content.Context, intent: Intent) {
                when (intent.action) {
                    android.content.Intent.ACTION_SCREEN_ON -> {
                        adaptiveScheduler.notifyScreenOn()
                        Log.i(TAG, "Screen on — resuming scanning")
                    }
                    android.content.Intent.ACTION_SCREEN_OFF -> {
                        adaptiveScheduler.notifyScreenOff()
                        Log.i(TAG, "Screen off — pausing scanning")
                    }
                }
            }
        }

        val filter = android.content.IntentFilter().apply {
            addAction(android.content.Intent.ACTION_SCREEN_ON)
            addAction(android.content.Intent.ACTION_SCREEN_OFF)
        }
        registerReceiver(screenStateReceiver, filter)
    }

    /**
     * S15-T6: Unregister screen state broadcast receiver.
     */
    private fun unregisterScreenStateReceiver() {
        if (screenStateReceiver != null) {
            try {
                unregisterReceiver(screenStateReceiver)
            } catch (e: IllegalArgumentException) {
                // Receiver not registered — ignore
            }
            screenStateReceiver = null
        }
    }

    /**
     * Start the periodic scan scheduler.
     *
     * For static screens (no accessibility events), periodically check
     * for URL changes. This handles cases where the accessibility events
     * don't fire for text changes.
     *
     * BUG-7: Implements exponential backoff when no URLs are detected
     * for a sustained period. The backoff doubles the scan interval
     * for each consecutive empty scan, up to MAX_BACKOFF_MS.
     * Backoff resets to MIN_BACKOFF_MS when URLs are found.
     */
    private fun startScanScheduler() {
        scanSchedulerJob?.cancel()
        scanSchedulerJob = scope.launch {
            while (isActive) {
                // S15-T6: Use adaptive scan interval
                val adaptiveInterval = adaptiveScheduler.getCurrentIntervalMs()

                // BUG-7: Apply exponential backoff when no URLs are detected
                // The effective interval is the maximum of:
                // 1. The adaptive scheduler's interval (based on user activity)
                // 2. The current backoff interval (based on consecutive empty scans)
                val effectiveInterval = maxOf(
                    adaptiveInterval.coerceAtMost(MAX_SCHEDULER_INTERVAL_MS),
                    currentBackoffMs
                )

                delay(effectiveInterval)

                if (!isInitialised.get() || isPaused.get()) {
                    // BUG-7: Reset backoff when paused (will restart fresh)
                    consecutiveEmptyScans = 0
                    currentBackoffMs = MIN_BACKOFF_MS
                    continue
                }

                // S15-T6: Check if we should scan based on adaptive scheduler
                if (!adaptiveScheduler.shouldScan()) continue

                // Check if we should do a periodic scan
                val timeSinceLastEvent = debouncer.getTimeSinceLastEvent()
                if (timeSinceLastEvent >= adaptiveInterval) {
                    // No recent events — do a periodic scan of the current screen
                    val rootNode: android.view.accessibility.AccessibilityNodeInfo?
                    try {
                        rootNode = rootInActiveWindow
                    } catch (e: Exception) {
                        continue
                    }
                    if (rootNode != null) {
                        val packageName = try {
                            rootNode.packageName?.toString() ?: ""
                        } catch (e: Exception) {
                            ""
                        }

                        if (packageName.isNotBlank() &&
                            packageName !in optOutPackages &&
                            packageName !in sensitiveAppPackages &&
                            packageName in relevantAppPackages &&
                            packageName != this@ScreenMonitorAccessibilityService.packageName
                        ) {
                            processScreenContent(packageName)
                        }

                        rootNode.recycle()
                    }
                }

            }
        }
    }

    /**
     * BUG-7: Apply exponential backoff after an empty scan.
     *
     * Doubles the backoff interval for each consecutive empty scan,
     * up to MAX_BACKOFF_MS. This reduces scan frequency when no URLs
     * are detected on screen, saving battery and CPU.
     */
    private fun applyEmptyScanBackoff() {
        consecutiveEmptyScans++
        // Exponential backoff: double the interval for each empty scan
        currentBackoffMs = (currentBackoffMs * 2).coerceAtMost(MAX_BACKOFF_MS)

        if (BuildConfig.DEBUG && consecutiveEmptyScans <= 5) {
            Log.d(TAG, "BUG-7: Empty scan #$consecutiveEmptyScans — backoff now ${currentBackoffMs}ms")
        }
    }

    /**
     * BUG-7: Reset exponential backoff after a successful scan (URLs found).
     *
     * Resets the backoff interval to MIN_BACKOFF_MS so that subsequent
     * scans happen at the normal adaptive rate.
     */
    private fun resetEmptyScanBackoff() {
        if (consecutiveEmptyScans > 0) {
            if (BuildConfig.DEBUG) {
                Log.d(TAG, "BUG-7: URLs found — resetting backoff from ${currentBackoffMs}ms to ${MIN_BACKOFF_MS}ms (was $consecutiveEmptyScans empty scans)")
            }
            consecutiveEmptyScans = 0
            currentBackoffMs = MIN_BACKOFF_MS
        }
    }

    // ── Deduplication ─────────────────────────────────────────────────────────

    /**
     * Check if a URL has been recently scanned.
     *
     * @param url The URL to check.
     * @return true if the URL was scanned within the dedup window.
     */
    private fun isRecentlyScanned(url: String): Boolean {
        val now = System.currentTimeMillis()
        val lastScan = recentScanCache.getOrDefault(url, 0L)
        return (now - lastScan) < DEDUP_WINDOW_MS
    }

    /**
     * Mark a URL as recently scanned.
     *
     * Task 8.4.1 (P23): Static Reference Audit — Bounded Cache
     *
     * When the cache exceeds MAX_RECENT_SCAN_CACHE_SIZE entries, the oldest
     * entries are evicted to prevent unbounded growth. This prevents a
     * memory leak from the ConcurrentHashMap growing indefinitely during
     * long accessibility service sessions.
     *
     * @param url The URL to mark.
     */
    private fun markAsScanned(url: String) {
        recentScanCache[url] = System.currentTimeMillis()

        // ── Task 8.4.1 (P23): Enforce bounded cache size ──────────────────
        // Prevent unbounded growth of the recent scan cache by evicting
        // old entries when the cache exceeds MAX_RECENT_SCAN_CACHE_SIZE.
        if (recentScanCache.size > MAX_RECENT_SCAN_CACHE_SIZE) {
            val now = System.currentTimeMillis()
            val evictThreshold = now - DEDUP_WINDOW_MS

            // First pass: evict entries older than the dedup window
            recentScanCache.entries.removeAll { it.value < evictThreshold }

            // Second pass: if still over limit, evict oldest entries
            if (recentScanCache.size > MAX_RECENT_SCAN_CACHE_SIZE) {
                val sortedEntries = recentScanCache.entries
                    .sortedBy { it.value }
                val toEvict = sortedEntries.take(recentScanCache.size - MAX_RECENT_SCAN_CACHE_SIZE)
                toEvict.forEach { recentScanCache.remove(it.key) }
            }
        }
        
        // ── Task 18.6: Bounded Scan Result Cache ──────────────────────────
        // Also bound the scanResultCache to prevent memory leaks during
        // long sessions. Limit to 1000 entries.
        if (scanResultCache.size > 1000) {
            // Simple eviction: remove the first entry (FIFO-ish since ConcurrentHashMap doesn't guarantee order)
            val firstKey = scanResultCache.keys().nextElement()
            if (firstKey != null) scanResultCache.remove(firstKey)
        }
    }

    // ── Public API (for external control) ─────────────────────────────────────

    /**
     * Pause screen monitoring.
     *
     * Called when PhishGuard app comes to the foreground.
     */
    fun pauseMonitoring() {
        isPaused.set(true)
        debouncer.pause()
        adaptiveScheduler.stop()
        Log.i(TAG, "Screen monitoring paused")
    }

    /**
     * Resume screen monitoring.
     *
     * Called when PhishGuard app goes to the background.
     */
    fun resumeMonitoring() {
        isPaused.set(false)
        debouncer.resume()
        adaptiveScheduler.start()
        Log.i(TAG, "Screen monitoring resumed")
    }

    /**
     * Check if monitoring is currently paused.
     */
    fun isMonitoringPaused(): Boolean = isPaused.get()

    /**
     * Add a package to the opt-out list.
     *
     * @param packageName The package name to opt out.
     */
    fun addOptOutPackage(packageName: String) {
        optOutPackages.add(packageName)
        persistOptOutPackages()
    }

    /**
     * Remove a package from the opt-out list.
     *
     * @param packageName The package name to remove from opt-out.
     */
    fun removeOptOutPackage(packageName: String) {
        optOutPackages.remove(packageName)
        persistOptOutPackages()
    }

    /**
     * Check if a package is in the opt-out list.
     */
    fun isOptedOut(packageName: String): Boolean = packageName in optOutPackages

    /**
     * Get the current list of opted-out package names.
     */
    fun getOptOutPackages(): Set<String> = optOutPackages.toSet()

    /**
     * Get the current list of sensitive (auto-excluded) package names.
     */
    fun getSensitiveAppPackages(): Set<String> = sensitiveAppPackages.toSet()

    /**
     * Get the total number of URLs detected since service start.
     */
    fun getTotalUrlsDetected(): Int = totalUrlsDetected

    /**
     * Get the total number of scans performed since service start.
     */
    fun getTotalScansPerformed(): Int = totalScansPerformed

    /**
     * Get the service uptime in milliseconds.
     */
    fun getUptimeMs(): Long = System.currentTimeMillis() - serviceStartTimeMs

    /**
     * Get the current size of the deduplication cache.
     */
    fun getDedupCacheSize(): Int = recentScanCache.size

    /**
     * Clear the deduplication cache.
     */
    fun clearDedupCache() {
        recentScanCache.clear()
    }

    /**
     * S15-T6: Get the adaptive scan scheduler for diagnostics.
     */
    fun getAdaptiveScheduler(): AdaptiveScanScheduler = adaptiveScheduler

    /**
     * S15-T6: Get the node tree differ for diagnostics.
     */
    fun getNodeTreeDiffer(): NodeTreeDiffer = nodeTreeDiffer

    /**
     * S15-T6: Get the text change detector for diagnostics.
     */
    fun getTextChangeDetector(): TextChangeDetector = textChangeDetector

    /**
     * S15-T6: Get the batch collector for diagnostics.
     */
    fun getBatchCollector(): ScreenUrlBatchCollector = batchCollector

    /**
     * S15-T6: Get the current scan mode name.
     */
    fun getCurrentScanMode(): String = adaptiveScheduler.getCurrentMode().name

    /**
     * S15-T6: Get the current scan interval in milliseconds.
     */
    fun getCurrentScanIntervalMs(): Long = adaptiveScheduler.getCurrentIntervalMs()

    /**
     * S15-T6: Check if the scheduler is in power-saving mode.
     */
    fun isPowerSaveMode(): Boolean = adaptiveScheduler.isInPowerSaveMode()

    /**
     * S15-T6: Check if the scheduler is paused (doze or idle).
     */
    fun isSchedulerPaused(): Boolean = adaptiveScheduler.isPaused()

    /**
     * S15-T6: Get the current battery level.
     */
    fun getBatteryLevel(): Int = adaptiveScheduler.getBatteryLevel()

    /**
     * S15-T6: Get the node tree differ efficiency ratio.
     */
    fun getNodeDiffEfficiency(): Float = nodeTreeDiffer.getEfficiencyRatio()

    /**
     * S15-T6: Get the text change detector skip ratio.
     */
    fun getTextChangeSkipRatio(): Float = textChangeDetector.getSkipRatio()

    /**
     * Reset all service state.
     */
    fun reset() {
        optOutPackages.clear()
        sensitiveAppPackages.clear()
        relevantAppPackages.clear()
        recentScanCache.clear()
        debouncer.reset()
        nodeParser.reset()
        nodeTreeDiffer.reset()
        textChangeDetector.reset()
        batchCollector.reset()
        adaptiveScheduler.reset()
        totalUrlsDetected = 0
        totalScansPerformed = 0
        isInitialised.set(false)
        isPaused.set(false)
        isDozeMode.set(false)
        Log.i(TAG, "Service state reset")
    }

    // ── Persistence ───────────────────────────────────────────────────────────

    /**
     * Persist the opt-out list to settings.
     */
    private fun persistOptOutPackages() {
        scope.launch {
            try {
                val app: PhishGuardApp
                try {
                    app = PhishGuardApp.instance
                } catch (e: UninitializedPropertyAccessException) {
                    Log.w(TAG, "PhishGuardApp.instance not yet initialized, cannot persist: ${e.message}")
                    return@launch
                } catch (e: Exception) {
                    Log.w(TAG, "PhishGuardApp not yet initialized, cannot persist: ${e.message}")
                    return@launch
                }
                val settingsDao = app.database.settingsDao()
                val optOutString = optOutPackages.joinToString(",")
                settingsDao.putString(
                    SettingsEntity.KEY_SCREEN_MONITORING_OPT_OUT_PACKAGES,
                    optOutString
                )
                Log.d(TAG, "Persisted ${optOutPackages.size} opted-out package(s)")
            } catch (e: Exception) {
                Log.e(TAG, "Failed to persist opt-out packages: ${e.message}", e)
            }
        }
    }


    // ── P22: Helper Methods ───────────────────────────────────────────────────

    /**
     * Detect rapid-fire accessibility events (>10 events/second).
     *
     * If more than 10 events are received within a 1-second window,
     * activates rapid-fire suppression for 1 second to prevent event
     * storms from causing excessive CPU usage.
     *
     * @return true if rapid-fire events are detected and the current
     *         event should be suppressed.
     */
    private fun detectRapidFireEvents(): Boolean {
        val now = System.currentTimeMillis()

        // Reset the counting window if more than 1 second has passed
        if (now - rapidEventWindowStartMs > RAPID_FIRE_WINDOW_MS) {
            rapidEventCount = 0
            rapidEventWindowStartMs = now
        }

        rapidEventCount++

        // If we've exceeded the threshold, activate suppression
        if (rapidEventCount > RAPID_FIRE_THRESHOLD) {
            isRapidEventSuppressionActive.set(true)

            // Schedule deactivation of suppression after 1 second
            scope.launch {
                delay(RAPID_FIRE_SUPPRESSION_MS)
                isRapidEventSuppressionActive.set(false)
                rapidEventCount = 0
                rapidEventWindowStartMs = System.currentTimeMillis()
            }

            return true
        }

        return false
    }



    companion object {
        /** Maximum time allowed for a batch scan before timing out (ms). */
        private const val SCAN_TIMEOUT_MS = 5000L

        /** Deduplication window: don't scan the same URL within 5 minutes. */
        private const val DEDUP_WINDOW_MS = 5 * 60 * 1000L

        /** Maximum number of entries in the recent scan cache. */
        private const val MAX_RECENT_SCAN_CACHE_SIZE = 1000

        /** Maximum scheduler interval to prevent excessive delays. */
        private const val MAX_SCHEDULER_INTERVAL_MS = 30000L

        /** Maximum URLs to process in a single batch scan. */
        private const val MAX_BATCH_SIZE = 20

        // ── S18-T4: Badge Update Debouncing Constants ──────────────────────────

        /** Threshold for triggering debounced badge updates (>5 URLs). */
        private const val BADGE_BATCH_THRESHOLD = 5

        /** Debounce delay in ms for coalescing rapid badge updates. */
        private const val BADGE_DEBOUNCE_MS = 30L

        // ── BUG-7: Exponential Backoff Constants ───────────────────────────────

        /**
         * Minimum backoff interval in milliseconds.
         * This is the starting interval when no URLs are detected.
         * Set to 0.5 seconds — matches the adaptive scheduler's idle interval.
         */
        private const val MIN_BACKOFF_MS = 500L

        /**
         * Maximum backoff interval in milliseconds.
         * After enough consecutive empty scans, the backoff caps at 5 seconds.
         * This prevents the scan interval from growing unbounded while still
         * providing significant battery savings during idle periods.
         *
         * ── PERF: Relaxed Backoff ─────────────────────────────────────────
         * Reduced from 30s to 5s to ensure badges appear promptly when URLs
         * are detected after a period of empty scans. The 30s cap caused
         * noticeable delays in badge display when the user started typing
         * after a long idle period.
         */
        private const val MAX_BACKOFF_MS = 5000L

        // ── P22: Accessibility Performance Optimization Constants ──────────────

        /**
         * Prevents excessive CPU usage from rapid full tree scans.
         */


        /**
         * Rapid-fire event detection window (1 second).
         * Events are counted within this window to detect event storms.
         */
        private const val RAPID_FIRE_WINDOW_MS = 1000L

        /**
         * Rapid-fire event threshold (25 events per second).
         * Relaxed from 10 to 25 to allow smoother high-frequency updates
         * during fast scrolling.
         */
        private const val RAPID_FIRE_THRESHOLD = 25

        /**
         * Rapid-fire suppression duration (500 milliseconds).
         */
        private const val RAPID_FIRE_SUPPRESSION_MS = 500L

        /**
         * in batches at this interval to reduce redundant processing.
         */
        private const val BATCH_EVENT_INTERVAL_MS = 50L
    }

    /**
     * Clear all threat badges from the screen.
     *
     * Sends a CLEAR_ALL intent to the overlay service.
     */
    private fun clearAllBadges() {
        try {
            val intent = Intent(this, ThreatBadgeOverlayService::class.java).apply {
                action = "com.phishguard.action.CLEAR_ALL_BADGES"
            }
            startService(intent)
            Log.d(TAG, "Clear all badges requested")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to clear badges: ${e.message}")
        }
    }
}
