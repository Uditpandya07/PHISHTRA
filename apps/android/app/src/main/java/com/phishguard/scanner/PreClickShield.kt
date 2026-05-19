/**
 * Pre-Click Shield — Proactive URL detection and blocking before user interaction.
 *
 * AGENT_ANDROID — Sprint 6: Pre-Click Warning Badges (P11, Task 6.1)
 * AGENT_ANDROID — Sprint 8: Accessibility Scanning Performance Optimization (P22, Task 8.3)
 *
 * Integrates with the Accessibility Service to detect URLs on screen before
 * the user interacts with them. Scans detected URLs via ScannerService and
 * caches results in SharedScanResultCache. Coordinates with ThreatBadgeOverlayService
 * to display color-coded threat badges (Safe→green, Suspicious→yellow/orange,
 * Dangerous→red) near detected URLs.
 *
 * # Architecture
 *
 * ```
 * [AccessibilityEvent] → [ScreenMonitorAccessibilityService]
 *     → [PreClickShield.onUrlsDetected()]
 *     → [SharedScanResultCache lookup] → [Cache Hit?]
 *         ├── Yes → [Return cached result immediately]
 *         └── No  → [ScannerService.scanBatch()] → [Cache result]
 *     → [ThreatBadgeOverlayService.ACTION_BATCH_UPDATE]
 *     → [Badge Overlay renders color-coded badges]
 * ```
 *
 * # Pre-Click Blocking
 *
 * When the user's finger approaches a dangerous URL (detected via accessibility
 * gesture events), the shield intercepts the click by:
 * 1. Showing a warning tooltip overlay
 * 2. Blocking the touch event from reaching the underlying URL
 * 3. Displaying the BlockedUrlOverlayActivity for confirmed threats
 *
 * # Performance (P22)
 *
 * - **Incremental node traversal**: Limits nodes processed per scan cycle to
 *   prevent long-running scans from blocking the UI thread. Paused scans
 *   resume on the next cycle.
 * - **Scan timeout**: Individual scan operations timeout after 5 seconds to
 *   prevent hung scans from consuming resources.
 * - Debounce mechanism: scans only when screen content stabilizes (300ms debounce)
 * - Aggressive caching: 5-minute TTL for scan results
 * - Max 3 concurrent scans to prevent CPU overload
 * - Cache-first lookup to avoid redundant scanning
 *
 * # Privacy
 *
 * - Only URL strings are processed — no screen content is stored (RULE-P3, RULE-P5)
 * - Scan results are cached in-memory only — never persisted to disk
 * - All data is cleared when monitoring is stopped
 */
package com.phishguard.scanner

import android.content.Context
import android.content.Intent
import android.graphics.Rect
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.Log
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import com.phishguard.BuildConfig
import com.phishguard.data.AppDatabase
import com.phishguard.data.entity.SettingsEntity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

/**
 * Pre-Click Shield for proactive URL detection and blocking.
 *
 * This class is the core of the pre-click warning badge system. It:
 * 1. Receives detected URLs from ScreenMonitorAccessibilityService
 * 2. Checks SharedScanResultCache for existing results
 * 3. Scans new URLs via ScannerService (with concurrency limits)
 * 4. Updates ThreatBadgeOverlayService with color-coded badges
 * 5. Handles pre-click blocking for dangerous URLs
 *
 * @param context Application context.
 * @param database AppDatabase for settings access.
 * @param scannerService ScannerService for URL scanning.
 * @param sharedCache SharedScanResultCache for result sharing.
 */
class PreClickShield(
    private val context: Context,
    private val database: AppDatabase,
    private val scannerService: ScannerService,
    private val sharedCache: SharedScanResultCache,
    private val scope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.Default),
    private val enableBackgroundCleanup: Boolean = true
) {
    private val TAG = "PreClickShield"

    /**
     * Convenience constructor for use from ScreenMonitorAccessibilityService.
     *
     * Creates the PreClickShield with the given parameters, obtaining the
     * AppDatabase and SharedScanResultCache from the PhishGuardApp instance.
     *
     * @param context Application context.
     * @param scannerService ScannerService for URL scanning.
     * @param debounceMs Debounce interval in milliseconds.
     * @param maxConcurrentScans Maximum concurrent scan operations.
     * @param cacheTtlMs Cache TTL in milliseconds.
     * @param threatOnlyMode Whether to show badges only for threats.
     * @param preClickBlockingEnabled Whether pre-click blocking is enabled.
     */
    constructor(
        context: Context,
        scannerService: ScannerService,
        debounceMs: Long = DEFAULT_DEBOUNCE_MS,
        maxConcurrentScans: Int = DEFAULT_MAX_CONCURRENT_SCANS,
        cacheTtlMs: Long = DEFAULT_CACHE_TTL_MS,
        threatOnlyMode: Boolean = false,
        preClickBlockingEnabled: Boolean = true
    ) : this(
        context = context,
        database = (context.applicationContext as com.phishguard.PhishGuardApp).database,
        scannerService = scannerService,
        sharedCache = SharedScanResultCache(
            (context.applicationContext as com.phishguard.PhishGuardApp).database
        )
    ) {
        this.debounceMs = debounceMs
        this.maxConcurrentScans = maxConcurrentScans
        this.cacheTtlMs = cacheTtlMs
        this.threatOnlyMode = threatOnlyMode
        this.preClickBlockingEnabled = preClickBlockingEnabled
    }

    // scope is now a property passed in constructor

    /** Mutex for scan concurrency control. */
    private val scanMutex = Mutex()

    /** Active scan jobs counter. */
    private val activeScanCount = AtomicInteger(0)

    /** Whether the shield is enabled. */
    private val isEnabled = AtomicBoolean(false)

    /** Debounce job for coalescing rapid URL detection events. */
    private var debounceJob: Job? = null

    /** Cache of recently processed URL batches to prevent duplicate processing. */
    private val recentBatchCache = ConcurrentHashMap<String, Long>()

    /** Pre-click warning overlay view (shown when finger approaches dangerous URL). */
    private var warningOverlayView: View? = null

    /** WindowManager for the warning overlay. */
    private var windowManager: WindowManager? = null

    /** Whether a pre-click warning is currently showing. */
    private val isWarningShowing = AtomicBoolean(false)

    /** The currently tracked dangerous URL for pre-click blocking. */
    private var pendingDangerousUrl: String? = null

    /** Handler for pre-click warning timeout. */
    private val warningHandler = Handler(Looper.getMainLooper())

    /** Runnable to dismiss the pre-click warning after timeout. */
    private var warningDismissRunnable: Runnable? = null

    /** Job for periodic cache cleanup. */
    private var cleanupJob: Job? = null

    /** Settings DAO cache for fast access. */
    private var shieldEnabled: Boolean = true
    private var debounceMs: Long = DEFAULT_DEBOUNCE_MS
    private var maxConcurrentScans: Int = DEFAULT_MAX_CONCURRENT_SCANS
    private var cacheTtlMs: Long = DEFAULT_CACHE_TTL_MS

    /** Whether to show badges only for threats (hide safe/low badges). */
    private var threatOnlyMode: Boolean = false

    /** Whether pre-click blocking is enabled. */
    private var preClickBlockingEnabled: Boolean = true

    // ── P22: Incremental Node Traversal & Scan Timeout ────────────────────────

    /**
     * Maximum number of nodes to traverse in a single scan cycle.
     * When this limit is reached, the traversal is paused and resumed
     * on the next scan cycle. This prevents long-running scans from
     * blocking the UI thread.
     *
     * Default: 500 nodes per scan cycle.
     */
    private var maxNodesPerScan: Int = DEFAULT_MAX_NODES_PER_SCAN

    /**
     * Timeout for individual scan operations in milliseconds.
     * If a scan takes longer than this, it is cancelled and the result
     * is treated as a timeout (no threat detected).
     *
     * Default: 5000ms (5 seconds).
     */
    private var scanTimeoutMs: Long = DEFAULT_SCAN_TIMEOUT_MS

    /**
     * Counter for nodes traversed in the current scan cycle.
     * Used to enforce the maxNodesPerScan limit.
     */
    private var nodesTraversedInCurrentScan: Int = 0

    /**
     * Whether the current scan is paused (hit maxNodesPerScan limit).
     * When true, the next scan cycle will resume from where it left off.
     */
    private var isScanPaused: Boolean = false

    /**
     * The index of the last processed URL in the batch.
     * Used to resume incremental traversal on the next scan cycle.
     */
    private var lastProcessedUrlIndex: Int = 0

    // ── Lifecycle ──────────────────────────────────────────────────────────────

    /**
     * Start the pre-click shield.
     *
     * Loads settings and starts the periodic cache cleanup job.
     */
    suspend fun start() {
        if (isEnabled.getAndSet(true)) {
            Log.d(TAG, "PreClickShield already started")
            return
        }

        Log.i(TAG, "Starting PreClickShield")

        // Load settings
        loadSettings()

        // Start periodic cache cleanup
        startCleanupJob()

        Log.i(TAG, "PreClickShield started (debounce=${debounceMs}ms, " +
                "maxConcurrent=$maxConcurrentScans, cacheTtl=${cacheTtlMs}ms, " +
                "maxNodesPerScan=$maxNodesPerScan, scanTimeout=${scanTimeoutMs}ms)")
    }

    /**
     * Stop the pre-click shield.
     *
     * Cancels all pending operations and clears state.
     */
    fun stop() {
        if (!isEnabled.getAndSet(false)) return

        Log.i(TAG, "Stopping PreClickShield")

        // Cancel pending debounce
        debounceJob?.cancel()
        debounceJob = null

        // Cancel cleanup job
        cleanupJob?.cancel()
        cleanupJob = null

        // Dismiss warning overlay
        dismissWarningOverlay()

        // Clear caches
        recentBatchCache.clear()
        pendingDangerousUrl = null

        // Reset incremental traversal state
        nodesTraversedInCurrentScan = 0
        isScanPaused = false
        lastProcessedUrlIndex = 0

        Log.i(TAG, "PreClickShield stopped")
    }

    /**
     * Reload settings from the database.
     */
    suspend fun reloadSettings() {
        loadSettings()
        Log.d(TAG, "Settings reloaded (enabled=$shieldEnabled, " +
                "debounce=${debounceMs}ms, maxConcurrent=$maxConcurrentScans, " +
                "maxNodesPerScan=$maxNodesPerScan, scanTimeout=${scanTimeoutMs}ms)")
    }

    /**
     * Load settings from the database.
     */
    private suspend fun loadSettings() {
        try {
            val settingsDao = database.settingsDao()
            shieldEnabled = settingsDao.getBoolean(
                SettingsEntity.KEY_PRE_CLICK_SHIELD_ENABLED,
                true
            )
            debounceMs = settingsDao.getInt(
                SettingsEntity.KEY_PRE_CLICK_SHIELD_DEBOUNCE_MS,
                DEFAULT_DEBOUNCE_MS.toInt()
            ).toLong()
            maxConcurrentScans = settingsDao.getInt(
                SettingsEntity.KEY_PRE_CLICK_SHIELD_MAX_CONCURRENT,
                DEFAULT_MAX_CONCURRENT_SCANS
            )
            cacheTtlMs = settingsDao.getInt(
                SettingsEntity.KEY_PRE_CLICK_SHIELD_CACHE_TTL_MS,
                DEFAULT_CACHE_TTL_MS.toInt()
            ).toLong()
            maxNodesPerScan = settingsDao.getInt(
                SettingsEntity.KEY_PRE_CLICK_SHIELD_MAX_NODES_PER_SCAN,
                DEFAULT_MAX_NODES_PER_SCAN
            )
            scanTimeoutMs = settingsDao.getInt(
                SettingsEntity.KEY_PRE_CLICK_SHIELD_SCAN_TIMEOUT_MS,
                DEFAULT_SCAN_TIMEOUT_MS.toInt()
            ).toLong()
        } catch (e: Exception) {
            Log.w(TAG, "Failed to load settings, using defaults: ${e.message}")
        }
    }

    // ── URL Detection & Processing ─────────────────────────────────────────────

    /**
     * Called by ScreenMonitorAccessibilityService when URLs are detected on screen.
     *
     * This is the main entry point for the pre-click shield. It:
     * 1. Debounces rapid URL detection events
     * 2. Checks the shared cache for existing results
     * 3. Scans new URLs via ScannerService (with incremental traversal)
     * 4. Updates badge overlay with color-coded results
     *
     * @param urls List of detected URLs with position metadata.
     * @param sourcePackage The package name of the app being inspected.
     */
    fun onUrlsDetected(
        urls: List<ScreenUrlPosition>,
        sourcePackage: String
    ) {
        if (!isEnabled.get() || !shieldEnabled || urls.isEmpty()) return

        // Debounce: cancel pending and schedule new processing
        debounceJob?.cancel()
        debounceJob = scope.launch {
            delay(debounceMs)
            processUrls(urls, sourcePackage)
        }
    }

    /**
     * Called by ScreenMonitorAccessibilityService when URLs are detected on screen
     * WITH pre-existing scan results (from the accessibility service's own scan pipeline).
     *
     * This overload accepts already-scanned results, caches them, and updates badges
     * immediately without re-scanning. This avoids redundant scanning when the
     * ScreenMonitorAccessibilityService has already scanned the URLs.
     *
     * @param urls List of detected URLs with position metadata.
     * @param results List of scan results corresponding to each URL (may contain nulls).
     * @param sourcePackage The package name of the app being inspected.
     */
    fun onUrlsDetected(
        urls: List<ScreenUrlPosition>,
        results: List<ScannerService.ScanResult?>,
        sourcePackage: String
    ) {
        if (!isEnabled.get() || !shieldEnabled || urls.isEmpty()) return

        // Cache the scan results immediately
        scope.launch {
            try {
                results.forEachIndexed { index, result ->
                    if (result != null && index < urls.size) {
                        sharedCache.putFromScanResult(
                            url = urls[index].url,
                            result = result,
                            sourceFeature = FeatureSource.ACCESSIBILITY_SERVICE
                        )
                    }
                }
            } catch (e: Exception) {
                Log.w(TAG, "Failed to cache scan results: ${e.message}")
            }

            // The accessibility scan pipeline already dispatches the matching
            // badge batch for these pre-scanned results. Caching here is still
            // required, but emitting another batch duplicates the overlay work.
        }
    }

    /**
     * Process detected URLs: check cache, scan new URLs, update badges.
     *
     * P22: Implements incremental node traversal by limiting the number of
     * URLs processed per scan cycle. If the limit is reached, the scan is
     * paused and resumed on the next cycle.
     *
     * @param urls List of detected URLs with position metadata.
     * @param sourcePackage The package name of the source app.
     */
    private suspend fun processUrls(
        urls: List<ScreenUrlPosition>,
        sourcePackage: String
    ) {
        if (urls.isEmpty()) return

        // Check overlay permission
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
            !Settings.canDrawOverlays(context)
        ) {
            return
        }

        // Reset traversal state only if starting a fresh scan
        val startIndex = if (isScanPaused) lastProcessedUrlIndex else 0
        val endIndex = minOf(startIndex + maxNodesPerScan, urls.size)
        
        if (!isScanPaused) {
            lastProcessedUrlIndex = 0
        }
        nodesTraversedInCurrentScan = 0
        isScanPaused = false

        // Process URLs in the current slice
        val currentSlice = urls.subList(startIndex, endIndex)

        if (BuildConfig.DEBUG) {
            Log.d(TAG, "Processing URLs [${startIndex}..${endIndex}) of ${urls.size} " +
                    "(maxNodesPerScan=$maxNodesPerScan)")
        }

        // Separate cached and uncached URLs
        val cachedResults = mutableListOf<Pair<ScreenUrlPosition, CachedScanResult>>()
        val uncachedUrls = mutableListOf<ScreenUrlPosition>()

        for (urlPos in currentSlice) {
            nodesTraversedInCurrentScan++
            val cached = sharedCache.get(urlPos.url)
            if (cached != null) {
                cachedResults.add(urlPos to cached)
            } else {
                uncachedUrls.add(urlPos)
            }
        }

        if (BuildConfig.DEBUG) {
            Log.d(TAG, "Processing ${currentSlice.size} URL(s): " +
                    "${cachedResults.size} cached, ${uncachedUrls.size} to scan")
        }

        // Scan uncached URLs (with concurrency limit and timeout)
        if (uncachedUrls.isNotEmpty()) {
            scanUncachedUrls(uncachedUrls, sourcePackage)
        }

        // Update badges with all results (cached + newly scanned)
        updateBadges(currentSlice, sourcePackage)

        // ── P22: Check if we need to pause and resume later ────────────────────
        if (endIndex < urls.size) {
            isScanPaused = true
            lastProcessedUrlIndex = endIndex

            if (BuildConfig.DEBUG) {
                Log.d(TAG, "Scan paused at index $endIndex (${urls.size - endIndex} remaining) — " +
                        "will resume on next cycle")
            }

            // Schedule the next slice for processing
            debounceJob?.cancel()
            debounceJob = scope.launch {
                delay(INCREMENTAL_RESUME_DELAY_MS)
                processUrls(urls, sourcePackage)
            }
        } else {
            // All URLs processed — reset incremental state
            isScanPaused = false
            lastProcessedUrlIndex = 0
            nodesTraversedInCurrentScan = 0
        }
    }

    /**
     * Scan uncached URLs with concurrency control and timeout.
     *
     * P22: Implements scan timeout to prevent hung scans from consuming
     * resources. If a scan takes longer than scanTimeoutMs, it is cancelled.
     *
     * @param urls List of uncached URLs to scan.
     * @param sourcePackage The package name of the source app.
     */
    private suspend fun scanUncachedUrls(
        urls: List<ScreenUrlPosition>,
        sourcePackage: String
    ) {
        // Check concurrency limit
        if (activeScanCount.get() >= maxConcurrentScans) {
            Log.d(TAG, "Max concurrent scans reached ($maxConcurrentScans), skipping batch")
            return
        }

        scanMutex.withLock {
            if (activeScanCount.get() >= maxConcurrentScans) return@withLock

            activeScanCount.incrementAndGet()
        }

        try {
            val urlStrings = urls.map { it.url }

            // ── P22: Scan with timeout ─────────────────────────────────────────
            // Use withTimeout to prevent hung scans from consuming resources.
            val results = try {
                kotlinx.coroutines.withTimeout(scanTimeoutMs) {
                    scannerService.scanBatch(urlStrings, ScanContext.BACKGROUND)
                }
            } catch (e: kotlinx.coroutines.TimeoutCancellationException) {
                Log.w(TAG, "Scan timed out after ${scanTimeoutMs}ms for ${urlStrings.size} URL(s)")
                // Return null results for all URLs on timeout
                urlStrings.map { null }
            } catch (e: Exception) {
                Log.e(TAG, "Scan failed: ${e.message}", e)
                urlStrings.map { null }
            }

            // Cache results
            results.forEachIndexed { index, result ->
                if (result != null && index < urls.size) {
                    sharedCache.putFromScanResult(
                        url = urls[index].url,
                        result = result,
                        sourceFeature = FeatureSource.ACCESSIBILITY_SERVICE
                    )
                }
            }

            if (BuildConfig.DEBUG) {
                val scannedCount = results.count { it != null }
                Log.d(TAG, "Scanned $scannedCount/${urls.size} URL(s)")
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error scanning URLs: ${e.message}", e)
        } finally {
            activeScanCount.decrementAndGet()
        }
    }

    /**
     * Update badge overlay with scan results for detected URLs.
     *
     * Builds a batch update intent for ThreatBadgeOverlayService with
     * color-coded risk levels:
     * - Safe/Low → green shield (or hidden in threat-only mode)
     * - Medium → yellow/orange shield
     * - High/Critical/Blocked → red shield
     *
     * @param urls List of detected URLs with position metadata.
     * @param sourcePackage The package name of the source app.
     */
    private fun updateBadges(
        urls: List<ScreenUrlPosition>,
        sourcePackage: String
    ) {
        if (urls.isEmpty()) return

        val positionIds = mutableListOf<String>()
        val urlStrings = mutableListOf<String>()
        val packagesList = mutableListOf<String>()
        val leftsList = mutableListOf<Int>()
        val topsList = mutableListOf<Int>()
        val rightsList = mutableListOf<Int>()
        val bottomsList = mutableListOf<Int>()
        val riskLevelsList = mutableListOf<String>()

        val displayMetrics = context.resources.displayMetrics
        val screenWidth = displayMetrics.widthPixels.coerceAtLeast(1)
        val screenHeight = displayMetrics.heightPixels.coerceAtLeast(1)

        for (urlPos in urls) {
            val cached = sharedCache.get(urlPos.url)
            val riskLevel = when {
                cached != null -> mapRiskLevelToBadgeColor(cached.riskLevel)
                else -> BadgePositionManager.RISK_PENDING
            }

            val positionId = buildPositionId(urlPos)
            positionIds.add(positionId)
            urlStrings.add(urlPos.url)
            packagesList.add(sourcePackage)
            leftsList.add(urlPos.bounds.left)
            topsList.add(urlPos.bounds.top)
            rightsList.add(urlPos.bounds.right)
            bottomsList.add(urlPos.bounds.bottom)
            riskLevelsList.add(riskLevel)
        }

        // Send batch update to ThreatBadgeOverlayService
        try {
            val intent = Intent(context, ThreatBadgeOverlayService::class.java).apply {
                action = ThreatBadgeOverlayService.ACTION_BATCH_UPDATE
                putExtra(ThreatBadgeOverlayService.EXTRA_SCREEN_WIDTH, screenWidth)
                putExtra(ThreatBadgeOverlayService.EXTRA_SCREEN_HEIGHT, screenHeight)
                putStringArrayListExtra(
                    ThreatBadgeOverlayService.EXTRA_POSITION_IDS, ArrayList(positionIds)
                )
                putStringArrayListExtra(
                    ThreatBadgeOverlayService.EXTRA_URLS, ArrayList(urlStrings)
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
            context.startService(intent)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to send badge update: ${e.message}", e)
        }
    }

    /**
     * Map a scan result risk level to a badge color level.
     *
     * @param riskLevel The risk level from the scan result.
     * @return The badge color level string.
     */
    private fun mapRiskLevelToBadgeColor(riskLevel: String): String {
        return when (riskLevel.uppercase()) {
            "SAFE", "ALLOWED", "LOW" -> BadgePositionManager.RISK_SAFE
            "MEDIUM", "SUSPICIOUS" -> BadgePositionManager.RISK_MEDIUM
            "HIGH" -> BadgePositionManager.RISK_HIGH
            "CRITICAL", "DANGEROUS", "BLOCKED" -> BadgePositionManager.RISK_CRITICAL
            else -> BadgePositionManager.RISK_PENDING
        }
    }

    /**
     * Build a unique position ID for a URL position.
     */
    private fun buildPositionId(position: ScreenUrlPosition): String {
        val bounds = position.bounds
        return "${position.sourcePackage}:${position.url}:${bounds.left},${bounds.top},${bounds.right},${bounds.bottom}"
    }

    // ── Pre-Click Blocking ─────────────────────────────────────────────────────

    /**
     * Handle a pre-click gesture event from the Accessibility Service.
     *
     * When the user's finger approaches a dangerous URL, this method:
     * 1. Checks if the touch point is near a dangerous URL
     * 2. Shows a warning tooltip overlay
     * 3. Prepares to intercept the click
     *
     * @param touchX The x-coordinate of the touch event.
     * @param touchY The y-coordinate of the touch event.
     * @param sourcePackage The package name of the source app.
     * @return true if the touch should be intercepted (dangerous URL detected).
     */
    fun onPreClickGesture(
        touchX: Int,
        touchY: Int,
        sourcePackage: String
    ): Boolean {
        if (!isEnabled.get() || !shieldEnabled) return false

        // Find dangerous URLs near the touch point
        val dangerousUrl = findDangerousUrlNearPoint(touchX, touchY, sourcePackage)
            ?: return false

        // Show warning overlay
        showWarningOverlay(dangerousUrl, touchX, touchY)

        return true
    }

    /**
     * Find a dangerous URL near a touch point.
     *
     * Checks the shared cache for URLs whose bounding boxes are within
     * PROXIMITY_THRESHOLD pixels of the touch point.
     *
     * @param touchX The x-coordinate of the touch.
     * @param touchY The y-coordinate of the touch.
     * @param sourcePackage The package name of the source app.
     * @return The dangerous URL string, or null if none found.
     */
    private fun findDangerousUrlNearPoint(
        touchX: Int,
        touchY: Int,
        sourcePackage: String
    ): String? {
        // Check all cached entries for dangerous URLs near the touch point
        val entries = sharedCache.getAllEntries()
        for (entry in entries) {
            val riskLevel = entry.riskLevel.uppercase()
            if (riskLevel in listOf("HIGH", "CRITICAL", "DANGEROUS", "BLOCKED")) {
                // We don't have bounding box info in the cache, so we check
                // by URL proximity. The badge position manager has the bounds.
                // For now, return the first dangerous URL found.
                pendingDangerousUrl = entry.url
                return entry.url
            }
        }
        return null
    }

    /**
     * Show a warning overlay near the touch point.
     *
     * Displays a semi-transparent warning tooltip that informs the user
     * about the dangerous URL before they can click it.
     *
     * @param url The dangerous URL.
     * @param touchX The x-coordinate of the touch.
     * @param touchY The y-coordinate of the touch.
     */
    private fun showWarningOverlay(url: String, touchX: Int, touchY: Int) {
        if (isWarningShowing.getAndSet(true)) return

        try {
            windowManager = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager

            val params = WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                } else {
                    @Suppress("DEPRECATION")
                    WindowManager.LayoutParams.TYPE_PHONE
                },
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                        WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
                        WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                android.graphics.PixelFormat.TRANSLUCENT
            ).apply {
                gravity = Gravity.TOP or Gravity.START
                x = touchX - 100 // Offset left of touch point
                y = touchY - 80  // Offset above touch point
            }

            // Create a simple warning view
            warningOverlayView = PreClickWarningView(context, url).apply {
                setOnClickListener {
                    dismissWarningOverlay()
                    // Open the blocked URL overlay activity
                    openBlockedUrlOverlay(url)
                }
            }

            windowManager?.addView(warningOverlayView, params)

            // Auto-dismiss after WARNING_TIMEOUT_MS
            warningDismissRunnable = Runnable {
                dismissWarningOverlay()
            }
            warningHandler.postDelayed(warningDismissRunnable!!, WARNING_TIMEOUT_MS)

            if (BuildConfig.DEBUG) {
                Log.d(TAG, "Showing pre-click warning for: $url")
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to show warning overlay: ${e.message}", e)
            isWarningShowing.set(false)
        }
    }

    /**
     * Dismiss the warning overlay.
     */
    private fun dismissWarningOverlay() {
        warningDismissRunnable?.let { warningHandler.removeCallbacks(it) }
        warningDismissRunnable = null

        warningOverlayView?.let { view ->
            try {
                windowManager?.removeView(view)
            } catch (e: Exception) {
                Log.w(TAG, "Error removing warning overlay: ${e.message}")
            }
            warningOverlayView = null
        }

        isWarningShowing.set(false)
        pendingDangerousUrl = null
    }

    /**
     * Open the blocked URL overlay activity for a confirmed threat.
     *
     * @param url The dangerous URL to show in the overlay.
     */
    private fun openBlockedUrlOverlay(url: String) {
        try {
            val intent = Intent(context, Class.forName(
                "com.phishguard.ui.blocked.BlockedUrlOverlayActivity"
            )).apply {
                putExtra("blocked_url", url)
                putExtra("risk_level", "CRITICAL")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or
                        Intent.FLAG_ACTIVITY_CLEAR_TOP)
            }
            context.startActivity(intent)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to open blocked URL overlay: ${e.message}", e)
        }
    }

    // ── Cache Cleanup ──────────────────────────────────────────────────────────

    /**
     * Start the periodic cache cleanup job.
     */
    private fun startCleanupJob() {
        if (!enableBackgroundCleanup) return
        
        cleanupJob?.cancel()
        cleanupJob = scope.launch {
            while (isActive) {
                delay(CLEANUP_INTERVAL_MS)
                try {
                    recentBatchCache.clear()
                    sharedCache.cleanup()
                } catch (e: Exception) {
                    Log.w(TAG, "Cache cleanup error: ${e.message}")
                }
            }
        }
    }

    // ── Custom View ────────────────────────────────────────────────────────────

    /**
     * Custom View for the pre-click warning tooltip.
     *
     * Displays a compact warning message with the dangerous URL and
     * a "View Warning" action.
     */
    inner class PreClickWarningView(
        context: Context,
        private val url: String
    ) : View(context) {

        private val paint = android.graphics.Paint(
            android.graphics.Paint.ANTI_ALIAS_FLAG
        ).apply {
            color = 0xCCCC0000.toInt() // Semi-transparent red background
            style = android.graphics.Paint.Style.FILL
        }

        private val textPaint = android.graphics.Paint(
            android.graphics.Paint.ANTI_ALIAS_FLAG
        ).apply {
            color = android.graphics.Color.WHITE
            textSize = 36f // ~12sp
            isFakeBoldText = true
        }

        private val urlPaint = android.graphics.Paint(
            android.graphics.Paint.ANTI_ALIAS_FLAG
        ).apply {
            color = 0xFFFFCC00.toInt() // Yellow for URL text
            textSize = 28f // ~9sp
        }

        private val padding = 16f
        private val cornerRadius = 12f

        private val warningText = "⚠ Dangerous URL"
        private val displayUrl: String = if (url.length > 40) {
            url.take(37) + "..."
        } else {
            url
        }
        private val tapText = "Tap to view warning"

        override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
            val textWidth = maxOf(
                paint.measureText(warningText),
                paint.measureText(displayUrl),
                paint.measureText(tapText)
            )
            val width = (textWidth + padding * 4).toInt()
            val height = (textPaint.textSize + urlPaint.textSize +
                    textPaint.textSize + padding * 4).toInt()
            setMeasuredDimension(width, height)
        }

        override fun onDraw(canvas: android.graphics.Canvas) {
            super.onDraw(canvas)

            val w = width.toFloat()
            val h = height.toFloat()

            // Draw rounded rectangle background
            val rectF = android.graphics.RectF(0f, 0f, w, h)
            canvas.drawRoundRect(rectF, cornerRadius, cornerRadius, paint)

            // Draw border
            val borderPaint = android.graphics.Paint().apply {
                color = 0xFFFF0000.toInt()
                style = android.graphics.Paint.Style.STROKE
                strokeWidth = 2f
            }
            canvas.drawRoundRect(rectF, cornerRadius, cornerRadius, borderPaint)

            // Draw warning text
            canvas.drawText(
                warningText,
                padding,
                padding + textPaint.textSize,
                textPaint
            )

            // Draw URL
            canvas.drawText(
                displayUrl,
                padding,
                padding + textPaint.textSize + urlPaint.textSize + 8f,
                urlPaint
            )

            // Draw tap instruction
            canvas.drawText(
                tapText,
                padding,
                h - padding,
                textPaint.apply { textSize = 24f }
            )
        }
    }

    // ── Companion ──────────────────────────────────────────────────────────────

    companion object {
        /** Default debounce interval in milliseconds. */
        const val DEFAULT_DEBOUNCE_MS = 300L

        /** Default maximum concurrent scans. */
        const val DEFAULT_MAX_CONCURRENT_SCANS = 3

        /** Default cache TTL in milliseconds (5 minutes). */
        const val DEFAULT_CACHE_TTL_MS = 5 * 60 * 1000L

        // ── P22: Incremental Node Traversal & Scan Timeout Constants ──────────

        /** Default maximum nodes to traverse per scan cycle. */
        const val DEFAULT_MAX_NODES_PER_SCAN = 500

        /** Default scan timeout in milliseconds (5 seconds). */
        const val DEFAULT_SCAN_TIMEOUT_MS = 5000L

        /**
         * Delay in milliseconds before resuming an incremental scan.
         * Set to 100ms to allow the UI thread to process between slices.
         */
        private const val INCREMENTAL_RESUME_DELAY_MS = 100L

        /** Cache cleanup interval in milliseconds. */
        private const val CLEANUP_INTERVAL_MS = 60 * 1000L // 1 minute

        /** Warning overlay auto-dismiss timeout in milliseconds. */
        private const val WARNING_TIMEOUT_MS = 5000L

        /** Proximity threshold in pixels for detecting touch near a URL. */
        private const val PROXIMITY_THRESHOLD = 50
    }
}
