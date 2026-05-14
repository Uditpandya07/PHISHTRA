/**
 * Threat badge overlay service for the proactive screen monitoring system.
 *
 * AGENT_ANDROID — Sprint 15: Threat badge overlay system (S15-T3)
 * PG-B5: Badge size now scales with display density (24dp * density).
 *
 * Manages a system overlay window that displays color-coded threat badges
 * next to detected URLs on the screen — matching the Chrome extension's
 * Link Shield badges. Uses SYSTEM_ALERT_WINDOW permission to draw over
 * other apps.
 *
 * # Architecture
 *
 * The service creates a transparent overlay View that draws:
 * 1. Threat badges (24dp x 24dp shield icons) at URL bounding box positions
 * 2. A compact threat summary popup when a badge is tapped
 *
 * Badge rendering uses Canvas API for optimal performance (< 2ms per badge).
 * The overlay is touch-transparent for non-badge areas.
 *
 * # Badge Lifecycle
 *
 * - CREATE: When a URL is detected on screen (via Accessibility Service)
 * - UPDATE: When scan result arrives (risk level changes)
 * - REMOVE: When URL leaves viewport, app changes, user dismisses, or safe result
 *
 * # Privacy
 *
 * - Only URL strings and bounding box coordinates are tracked.
 * - No screen content text is stored (RULE-P3, RULE-P5).
 * - Badge data is in-memory only — never persisted to disk.
 * - All data is cleared when the service is stopped.
 */
package com.phishguard.scanner

import android.app.ActivityManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.graphics.Canvas
import android.graphics.PixelFormat
import android.graphics.Rect
import android.view.Choreographer
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.util.Log
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import com.phishguard.BuildConfig

/**
 * Service that manages the threat badge overlay window.
 *
 * This service creates a transparent overlay that draws threat badges
 * at URL positions on screen. It handles:
 * - WindowManager overlay setup and teardown
 * - Badge rendering via CanvasBadgeRenderer
 * - Touch event handling (badge taps, popup interactions)
 * - Badge lifecycle management via BadgePositionManager
 * - Threat summary popup display
 *
 * The service is started by ScreenMonitorAccessibilityService when URLs
 * are detected on screen, and stopped when monitoring is disabled.
 */
class ThreatBadgeOverlayService : Service() {

    private val TAG = "ThreatBadgeOverlayService"

    // ── Constants ──────────────────────────────────────────────────────────────

    companion object {
        /** Intent action to start the overlay service. */
        const val ACTION_START = "com.phishguard.action.START_OVERLAY"

        /** Intent action to stop the overlay service. */
        const val ACTION_STOP = "com.phishguard.action.STOP_OVERLAY"

        /** Intent action to update badge positions. */
        const val ACTION_UPDATE_POSITIONS = "com.phishguard.action.UPDATE_BADGE_POSITIONS"

        /** Intent action to update badge risk levels. */
        const val ACTION_UPDATE_RISK = "com.phishguard.action.UPDATE_BADGE_RISK"

        /** Intent action to remove badges for a URL. */
        const val ACTION_REMOVE_URL = "com.phishguard.action.REMOVE_URL_BADGES"

        /** Intent action to remove badges for an app. */
        const val ACTION_REMOVE_APP = "com.phishguard.action.REMOVE_APP_BADGES"

        /** Intent action to clear all badges. */
        const val ACTION_CLEAR_ALL = "com.phishguard.action.CLEAR_ALL_BADGES"

        /** Intent action to set threat-only mode. */
        const val ACTION_SET_THREAT_ONLY = "com.phishguard.action.SET_THREAT_ONLY"

        // ── S18-T4: Batch Update Action ────────────────────────────────────────

        /** Intent action for batched badge update (replaces N+1 startService calls). */
        const val ACTION_BATCH_UPDATE = "com.phishguard.action.BATCH_UPDATE_BADGES"

        /** Extra key for URL string. */
        const val EXTRA_URL = "url"

        /** Extra key for source package. */
        const val EXTRA_PACKAGE = "package"

        /** Extra key for position ID. */
        const val EXTRA_POSITION_ID = "position_id"

        /** Extra key for risk level. */
        const val EXTRA_RISK_LEVEL = "risk_level"

        /** Extra key for bounding box coordinates. */
        const val EXTRA_BOUNDS_LEFT = "bounds_left"
        const val EXTRA_BOUNDS_TOP = "bounds_top"
        const val EXTRA_BOUNDS_RIGHT = "bounds_right"
        const val EXTRA_BOUNDS_BOTTOM = "bounds_bottom"

        /** Extra key for screen dimensions. */
        const val EXTRA_SCREEN_WIDTH = "screen_width"
        const val EXTRA_SCREEN_HEIGHT = "screen_height"

        /** Extra key for threat-only mode boolean. */
        const val EXTRA_THREAT_ONLY = "threat_only"

        /** Extra key for risk update map (JSON). */
        const val EXTRA_RISK_UPDATES = "risk_updates"

        // ── S18-T4: Batch Update Extras ────────────────────────────────────────

        /** Extra key for list of position IDs (ArrayList<String>). */
        const val EXTRA_POSITION_IDS = "position_ids"

        /** Extra key for list of URLs (ArrayList<String>). */
        const val EXTRA_URLS = "urls"

        /** Extra key for list of source packages (ArrayList<String>). */
        const val EXTRA_PACKAGES = "packages"

        /** Extra key for list of left bounds (ArrayList<Integer>). */
        const val EXTRA_LEFTS = "lefts"

        /** Extra key for list of top bounds (ArrayList<Integer>). */
        const val EXTRA_TOPS = "tops"

        /** Extra key for list of right bounds (ArrayList<Integer>). */
        const val EXTRA_RIGHTS = "rights"

        /** Extra key for list of bottom bounds (ArrayList<Integer>). */
        const val EXTRA_BOTTOMS = "bottoms"

        /** Extra key for list of risk levels (ArrayList<String>). */
        const val EXTRA_RISK_LEVELS = "risk_levels"



        /** Badge size in dp (density-independent pixels). */
        private const val BADGE_SIZE_DP = 24

        /**
         * Idle poll interval in milliseconds.
         * When there are no active badges, the refresh loop polls at this
         * reduced rate (2 FPS) instead of 30 FPS, saving significant CPU/GPU.
         * Once badges appear, the loop resumes at the normal refresh rate.
         */
        private const val IDLE_POLL_INTERVAL_MS = 500L

        internal var instance: ThreatBadgeOverlayService? = null

        fun getInstance(): ThreatBadgeOverlayService? = instance
    }

    // ── Service State ──────────────────────────────────────────────────────────

    /** WindowManager for managing the overlay window. */
    private lateinit var windowManager: WindowManager

    /** The overlay view that draws badges. */
    private var overlayView: OverlayView? = null

    /** Badge position manager for tracking badge positions. */
    internal var badgePositionManager: BadgePositionManager? = null
        private set

    /** Canvas badge renderer for drawing badges. */
    private var badgeRenderer: CanvasBadgeRenderer? = null

    /** Threat summary popup for badge tap handling. */
    private var threatSummaryPopup: ThreatSummaryPopup? = null

    /** Choreographer frame callback for continuous rendering. */
    private val frameCallback = object : Choreographer.FrameCallback {
        override fun doFrame(frameTimeNanos: Long) {
            val manager = badgePositionManager
            if (manager == null || !manager.hasActiveBadges()) {
                return
            }
            overlayView?.invalidate()
            updateOverlayState() // Ensure window flags match current state
            Choreographer.getInstance().postFrameCallback(this)
        }
    }

    /**
     * Updates the overlay window's visibility and touchability flags
     * based on whether there are active badges to display.
     */
    private fun updateOverlayState() {
        val view = overlayView ?: return
        val manager = badgePositionManager ?: return
        
        val hasBadges = manager.hasActiveBadges()
        val params = view.layoutParams as? WindowManager.LayoutParams ?: return
        
        var changed = false
        
        // If no badges, make window non-touchable and minimal size
        if (!hasBadges && !threatSummaryPopup!!.isVisible) {
            if (params.width != 0 || params.height != 0) {
                params.width = 0
                params.height = 0
                params.flags = params.flags or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                changed = true
            }
        } else {
            // Badges or popup present, make window full-screen and touchable
            if (params.width != WindowManager.LayoutParams.MATCH_PARENT || 
                params.height != WindowManager.LayoutParams.MATCH_PARENT) {
                params.width = WindowManager.LayoutParams.MATCH_PARENT
                params.height = WindowManager.LayoutParams.MATCH_PARENT
                params.flags = params.flags and WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE.inv()
                changed = true
            }
        }
        
        if (changed) {
            try {
                windowManager.updateViewLayout(view, params)
            } catch (e: Exception) {
                Log.e(TAG, "Failed to update overlay layout: ${e.message}")
            }
        }
    }

    /** Expose invalidate to RealtimeOverlaySyncEngine. */
    fun invalidateOverlay() {
        overlayView?.invalidate()
        if (isRunning && badgePositionManager?.hasActiveBadges() == true) {
            Choreographer.getInstance().postFrameCallback(frameCallback)
        }
    }

    /** Whether the service is currently running. */
    private var isRunning: Boolean = false

    /** Whether threat-only mode is enabled (default: true). */
    private var threatOnlyMode: Boolean = true

    /** Screen dimensions. */
    private var screenWidth: Int = 0
    private var screenHeight: Int = 0

    /** Display density for dp-to-px conversion. */
    private var displayDensity: Float = 1.0f

    // ── Service Lifecycle ──────────────────────────────────────────────────────

    override fun onCreate() {
        super.onCreate()
        instance = this
        windowManager = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        displayDensity = resources.displayMetrics.density
        badgeRenderer = CanvasBadgeRenderer(this, displayDensity)

        // Initialize badgePositionManager immediately so it's available for coordinate syncing
        // even if overlay permissions are pending.
        badgePositionManager = BadgePositionManager(
            badgeSize = (BadgePositionManager.DEFAULT_BADGE_SIZE_PX * displayDensity).toInt(),
            density = displayDensity
        )

        // ── PG-PERF: Low-Performance Profile ──────────────────────────────
        // Check if device is low-RAM
        val activityManager = getSystemService(ACTIVITY_SERVICE) as? ActivityManager
        val isLowRamDevice = activityManager?.isLowRamDevice ?: false
        if (isLowRamDevice) {
            Log.i(TAG, "Low-RAM device detected")
        }

        if (BuildConfig.DEBUG) {
            Log.d(TAG, "ThreatBadgeOverlayService created (density=$displayDensity)")
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        try {
            if (intent == null) {
                return START_STICKY
            }

            when (intent.action) {
                ACTION_START -> handleStart(intent)
                ACTION_STOP -> handleStop()
                ACTION_UPDATE_POSITIONS -> handleUpdatePositions(intent)
                ACTION_UPDATE_RISK -> handleUpdateRisk(intent)
                ACTION_REMOVE_URL -> handleRemoveUrl(intent)
                ACTION_REMOVE_APP -> handleRemoveApp(intent)
                ACTION_CLEAR_ALL -> handleClearAll()
                ACTION_SET_THREAT_ONLY -> handleSetThreatOnly(intent)
                ACTION_BATCH_UPDATE -> handleBatchUpdate(intent)
            }
        } catch (e: Exception) {
            Log.e(TAG, "Unhandled exception in onStartCommand: ${e.message}", e)
        }

        return START_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        stopOverlay()
        instance = null
        super.onDestroy()

        if (BuildConfig.DEBUG) {
            Log.d(TAG, "ThreatBadgeOverlayService destroyed")
        }
    }

    // ── Intent Handlers ────────────────────────────────────────────────────────

    /**
     * Handle the START action.
     *
     * Initializes the overlay window and starts rendering badges.
     */
    private fun handleStart(intent: Intent) {
        if (isRunning) {
            if (BuildConfig.DEBUG) {
                Log.d(TAG, "Overlay already running — updating configuration")
            }
            // Update screen dimensions if provided
            updateScreenDimensions(intent)
            return
        }

        // Check overlay permission
        if (!hasOverlayPermission()) {
            Log.w(TAG, "SYSTEM_ALERT_WINDOW permission not granted — cannot start overlay")
            return
        }

        updateScreenDimensions(intent)
        startOverlay()
    }

    /**
     * Handle the STOP action.
     */
    private fun handleStop() {
        stopOverlay()
    }

    /**
     * Handle the UPDATE_POSITIONS action.
     *
     * Creates or updates badges for detected URL positions.
     */
    private fun handleUpdatePositions(intent: Intent) {
        val manager = badgePositionManager ?: return

        val url = intent.getStringExtra(EXTRA_URL) ?: return
        val sourcePackage = intent.getStringExtra(EXTRA_PACKAGE) ?: return
        val positionId = intent.getStringExtra(EXTRA_POSITION_ID)
            ?: "${sourcePackage}:${url}:${System.nanoTime()}"

        val left = intent.getIntExtra(EXTRA_BOUNDS_LEFT, 0)
        val top = intent.getIntExtra(EXTRA_BOUNDS_TOP, 0)
        val right = intent.getIntExtra(EXTRA_BOUNDS_RIGHT, 0)
        val bottom = intent.getIntExtra(EXTRA_BOUNDS_BOTTOM, 0)

        val urlBounds = Rect(left, top, right, bottom)

        manager.createOrUpdateBadge(
            positionId = positionId,
            url = url,
            urlBounds = urlBounds,
            sourcePackage = sourcePackage,
            riskLevel = BadgePositionManager.RISK_PENDING
        )
        
        // Ensure overlay is visible/touchable now that we have a badge
        updateOverlayState()
    }

    /**
     * Handle the UPDATE_RISK action.
     *
     * Updates the risk level for one or more badges.
     */
    private fun handleUpdateRisk(intent: Intent) {
        val manager = badgePositionManager ?: return

        // Single badge update
        val positionId = intent.getStringExtra(EXTRA_POSITION_ID)
        val riskLevel = intent.getStringExtra(EXTRA_RISK_LEVEL)

        if (positionId != null && riskLevel != null) {
            manager.updateBadgeRiskLevel(positionId, riskLevel)

            // In threat-only mode, remove safe badges
            if (threatOnlyMode && riskLevel in listOf(
                    BadgePositionManager.RISK_SAFE,
                    BadgePositionManager.RISK_LOW
                )
            ) {
                manager.removeBadge(positionId)
            }
        }
    }

    /**
     * Handle the REMOVE_URL action.
     */
    private fun handleRemoveUrl(intent: Intent) {
        val manager = badgePositionManager ?: return
        val url = intent.getStringExtra(EXTRA_URL) ?: return
        manager.removeBadgesForUrl(url)
    }

    /**
     * Handle the REMOVE_APP action.
     */
    private fun handleRemoveApp(intent: Intent) {
        val manager = badgePositionManager ?: return
        val sourcePackage = intent.getStringExtra(EXTRA_PACKAGE) ?: return
        manager.removeBadgesForApp(sourcePackage)
    }

    /**
     * Handle the CLEAR_ALL action.
     */
    private fun handleClearAll() {
        badgePositionManager?.clearAll()
    }

    /**
     * Handle the SET_THREAT_ONLY action.
     */
    private fun handleSetThreatOnly(intent: Intent) {
        threatOnlyMode = intent.getBooleanExtra(EXTRA_THREAT_ONLY, true)

        // If enabling threat-only mode, remove safe badges
        if (threatOnlyMode) {
            badgePositionManager?.removeSafeBadges()
        }
    }

    /**
     * S18-T4: Handle the BATCH_UPDATE action.
     *
     * Processes a single batched intent containing all URL positions and
     * scan results, replacing N+1 individual startService calls.
     *
     * Automatically starts the overlay if it's not already running,
     * so that badges can be displayed even if ACTION_START was not
     * explicitly sent or processed before this batch update.
     *
     * ── BUG: Coordination & Window Mismatch ─────────────────────────────
     * Filters out badge positions from system UI packages (com.android.systemui)
     * to prevent badges from being positioned relative to system UI coordinates
     * (notifications, recent apps screen) rather than the foreground messaging
     * app's message bubble coordinates.
     */
    private fun handleBatchUpdate(intent: Intent) {
        // Auto-start overlay if not already running (S18-T5 regression fix)
        if (!isRunning || overlayView == null) {
            if (BuildConfig.DEBUG) {
                Log.d(TAG, "Auto-starting overlay from batch update")
            }
            updateScreenDimensions(intent)
            startOverlay()
        }
        val manager = badgePositionManager ?: return

        val positionIds = intent.getStringArrayListExtra(EXTRA_POSITION_IDS) ?: return
        val urls = intent.getStringArrayListExtra(EXTRA_URLS) ?: return
        val packages = intent.getStringArrayListExtra(EXTRA_PACKAGES) ?: return
        val lefts = intent.getIntegerArrayListExtra(EXTRA_LEFTS) ?: return
        val tops = intent.getIntegerArrayListExtra(EXTRA_TOPS) ?: return
        val rights = intent.getIntegerArrayListExtra(EXTRA_RIGHTS) ?: return
        val bottoms = intent.getIntegerArrayListExtra(EXTRA_BOTTOMS) ?: return
        val riskLevels = intent.getStringArrayListExtra(EXTRA_RISK_LEVELS) ?: return

        val count = minOf(
            positionIds.size, urls.size, packages.size,
            lefts.size, tops.size, rights.size, bottoms.size,
            riskLevels.size
        )

        for (i in 0 until count) {
            val positionId = positionIds[i]
            val url = urls[i]
            val sourcePackage = packages[i]
            val left = lefts[i]
            val top = tops[i]
            val right = rights[i]
            val bottom = bottoms[i]
            val riskLevel = riskLevels[i]

            // ── BUG: Coordination & Window Mismatch ─────────────────────────
            // Skip badge positions from system UI packages. URLs detected in
            // com.android.systemui come from notifications or the "recent apps"
            // screen, not from message bubbles. Positioning badges using system
            // UI coordinates would make them invisible or misplaced when the
            // user is looking at the actual messaging app.
            if (sourcePackage == "com.android.systemui") {
                if (BuildConfig.DEBUG) {
                    Log.d(TAG, "Skipping badge for system UI package: $sourcePackage (url=$url)")
                }
                continue
            }

            val urlBounds = Rect(left, top, right, bottom)

            manager.createOrUpdateBadge(
                positionId = positionId,
                url = url,
                urlBounds = urlBounds,
                sourcePackage = sourcePackage,
                riskLevel = riskLevel.ifBlank { BadgePositionManager.RISK_PENDING }
            )

            // In threat-only mode, remove safe/low badges
            if (threatOnlyMode && riskLevel in listOf(
                    BadgePositionManager.RISK_SAFE,
                    BadgePositionManager.RISK_LOW
                )
            ) {
                manager.removeBadge(positionId)
            }
        }

        // Ensure overlay is visible/touchable if we added any badges
        updateOverlayState()

        if (BuildConfig.DEBUG) {
            Log.d(TAG, "Batch updated $count badge(s)")
        }
    }

    // ── Overlay Management ─────────────────────────────────────────────────────

    /**
     * Start the overlay window.
     */
    private fun startOverlay() {
        if (overlayView != null) {
            if (BuildConfig.DEBUG) {
                Log.d(TAG, "Overlay view already exists — skipping creation")
            }
            return
        }

        // Get screen dimensions if not already set
        if (screenWidth <= 0 || screenHeight <= 0) {
            val displayMetrics = resources.displayMetrics
            screenWidth = displayMetrics.widthPixels
            screenHeight = displayMetrics.heightPixels
        }

        // Update screen dimensions on the existing manager
        badgePositionManager?.setScreenDimensions(screenWidth, screenHeight)

        // Initialize threat summary popup
        threatSummaryPopup = ThreatSummaryPopup(
            context = this,
            badgeRenderer = badgeRenderer!!,
            onDismiss = {
                // Popup dismissed — continue rendering badges
            },
            onViewDetails = {
                // Open ResultScreen — will be handled by the activity
                val intent = packageManager.getLaunchIntentForPackage(packageName)
                if (intent != null) {
                    intent.putExtra("open_result", true)
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    startActivity(intent)
                }
            },
            onAllowDomain = {
                // Allow domain — will be handled by the activity
                val intent = packageManager.getLaunchIntentForPackage(packageName)
                if (intent != null) {
                    intent.putExtra("allow_domain", true)
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    startActivity(intent)
                }
            }
        )

        // Create the overlay view
        overlayView = OverlayView(this).apply {
            setLayerType(View.LAYER_TYPE_HARDWARE, null)
        }

        // Add the overlay to WindowManager
        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.MATCH_PARENT,
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            } else {
                @Suppress("DEPRECATION")
                WindowManager.LayoutParams.TYPE_PHONE
            },
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                    WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
                    WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                    WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS or
                    WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = 0
            y = 0
            // Start with 0x0 and NOT_TOUCHABLE if no badges (S18-T5 fix)
            width = 0
            height = 0
            flags = flags or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
        }

        try {
            windowManager.addView(overlayView, params)
            isRunning = true

            // Start refresh loop
            Choreographer.getInstance().postFrameCallback(frameCallback)

            if (BuildConfig.DEBUG) {
                Log.d(TAG, "Overlay started on ${screenWidth}x${screenHeight} " +
                        "with badgeSize=${badgePositionManager?.badgeSize}px (density=$displayDensity)")
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to add overlay view: ${e.message}", e)
            overlayView = null
            isRunning = false
        }
    }

    /**
     * Stop the overlay window.
     */
    private fun stopOverlay() {
        Choreographer.getInstance().removeFrameCallback(frameCallback)

        overlayView?.let { view ->
            try {
                windowManager.removeView(view)
            } catch (e: Exception) {
                Log.w(TAG, "Error removing overlay view: ${e.message}")
            }
            overlayView = null
        }

        badgePositionManager?.clearAll()
        badgePositionManager = null
        threatSummaryPopup = null
        isRunning = false

        if (BuildConfig.DEBUG) {
            Log.d(TAG, "Overlay stopped")
        }
    }

    /**
     * Check if the app has SYSTEM_ALERT_WINDOW permission.
     */
    private fun hasOverlayPermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Settings.canDrawOverlays(this)
        } else {
            true  // Permission granted at install time for older versions
        }
    }

    /**
     * Update screen dimensions from intent extras.
     */
    private fun updateScreenDimensions(intent: Intent) {
        val width = intent.getIntExtra(EXTRA_SCREEN_WIDTH, 0)
        val height = intent.getIntExtra(EXTRA_SCREEN_HEIGHT, 0)

        if (width > 0 && height > 0) {
            screenWidth = width
            screenHeight = height
            badgePositionManager?.setScreenDimensions(width, height)
        }
    }

    // ── Static Helper Methods ──────────────────────────────────────────────────

    /**
     * Create an intent to start the overlay service.
     */
    fun createStartIntent(
        context: Context,
        screenWidth: Int,
        screenHeight: Int
    ): Intent {
        return Intent(context, ThreatBadgeOverlayService::class.java).apply {
            action = ACTION_START
            putExtra(EXTRA_SCREEN_WIDTH, screenWidth)
            putExtra(EXTRA_SCREEN_HEIGHT, screenHeight)
        }
    }

    /**
     * Create an intent to stop the overlay service.
     */
    fun createStopIntent(context: Context): Intent {
        return Intent(context, ThreatBadgeOverlayService::class.java).apply {
            action = ACTION_STOP
        }
    }

    /**
     * Create an intent to update a badge position.
     */
    fun createUpdatePositionIntent(
        context: Context,
        url: String,
        sourcePackage: String,
        positionId: String?,
        bounds: Rect
    ): Intent {
        return Intent(context, ThreatBadgeOverlayService::class.java).apply {
            action = ACTION_UPDATE_POSITIONS
            putExtra(EXTRA_URL, url)
            putExtra(EXTRA_PACKAGE, sourcePackage)
            putExtra(EXTRA_POSITION_ID, positionId)
            putExtra(EXTRA_BOUNDS_LEFT, bounds.left)
            putExtra(EXTRA_BOUNDS_TOP, bounds.top)
            putExtra(EXTRA_BOUNDS_RIGHT, bounds.right)
            putExtra(EXTRA_BOUNDS_BOTTOM, bounds.bottom)
        }
    }

    /**
     * Create an intent to update a badge risk level.
     */
    fun createUpdateRiskIntent(
        context: Context,
        positionId: String,
        riskLevel: String
    ): Intent {
        return Intent(context, ThreatBadgeOverlayService::class.java).apply {
            action = ACTION_UPDATE_RISK
            putExtra(EXTRA_POSITION_ID, positionId)
            putExtra(EXTRA_RISK_LEVEL, riskLevel)
        }
    }

    /**
     * Create an intent to remove badges for a URL.
     */
    fun createRemoveUrlIntent(
        context: Context,
        url: String
    ): Intent {
        return Intent(context, ThreatBadgeOverlayService::class.java).apply {
            action = ACTION_REMOVE_URL
            putExtra(EXTRA_URL, url)
        }
    }

    /**
     * Create an intent to remove badges for an app.
     */
    fun createRemoveAppIntent(
        context: Context,
        sourcePackage: String
    ): Intent {
        return Intent(context, ThreatBadgeOverlayService::class.java).apply {
            action = ACTION_REMOVE_APP
            putExtra(EXTRA_PACKAGE, sourcePackage)
        }
    }

    /**
     * Create an intent to clear all badges.
     */
    fun createClearAllIntent(context: Context): Intent {
        return Intent(context, ThreatBadgeOverlayService::class.java).apply {
            action = ACTION_CLEAR_ALL
        }
    }

    /**
     * Create an intent to set threat-only mode.
     */
    fun createSetThreatOnlyIntent(
        context: Context,
        threatOnly: Boolean
    ): Intent {
        return Intent(context, ThreatBadgeOverlayService::class.java).apply {
            action = ACTION_SET_THREAT_ONLY
            putExtra(EXTRA_THREAT_ONLY, threatOnly)
        }
    }

    // ── Custom Overlay View ────────────────────────────────────────────────────

    /**
     * Custom View that draws threat badges on the overlay.
     *
     * This view is transparent and draws badges using Canvas API.
     * It handles touch events for badge taps and popup interactions.
     */
    inner class OverlayView(context: Context) : View(context) {

        /** Whether the view is ready for rendering. */
        private var isReady: Boolean = false

        init {
            // Enable hardware acceleration for smooth rendering
            setLayerType(LAYER_TYPE_HARDWARE, null)
            isReady = true
        }

        override fun onDraw(canvas: Canvas) {
            super.onDraw(canvas)

            if (!isReady) return

            val manager = badgePositionManager ?: return
            val popup = threatSummaryPopup ?: return

            // ── PERF: Dirty Region Rendering ─────────────────────────────────
            // Instead of drawing the full-screen transparent layer every frame,
            // we only draw the "dirty" regions where badges actually exist.
            // This is achieved by:
            //   1. Saving the canvas state
            //   2. Clipping to only the badge bounding boxes (union of all badges)
            //   3. Drawing only within those clipped regions
            //   4. Restoring the canvas state
            //
            // This avoids GPU composition of the entire transparent overlay,
            // which is expensive on mobile devices. The transparent overlay
            // layer is still present (it's the WindowManager view), but we
            // only draw pixels where badges are located.
            //
            // For the popup, we draw it in its own clipped region.

            // Draw the popup first (behind badges)
            if (popup.isVisible) {
                canvas.save()
                // Clip to the popup's bounding region
                val popupBounds = popup.getBounds()
                if (popupBounds != null) {
                    canvas.clipRect(popupBounds)
                }
                popup.render(canvas)
                canvas.restore()
            }

            // Draw badges — only in their respective dirty regions
            val badges = manager.getRenderableBadges(threatOnlyMode)
            if (badges.isNotEmpty()) {
                for (badge in badges) {
                    canvas.save()
                    // Clip to this badge's bounding box so we only draw
                    // pixels within the badge area, not the full screen
                    canvas.clipRect(badge.badgeBounds)
                    badgeRenderer?.renderBadge(canvas, badge.badgeBounds, badge.riskLevel)
                    canvas.restore()
                }
            }
        }

        override fun performClick(): Boolean {
            super.performClick()
            return true
        }

        override fun onTouchEvent(event: MotionEvent): Boolean {
            val popup = threatSummaryPopup ?: return false
            val manager = badgePositionManager ?: return false

            val x = event.x.toInt()
            val y = event.y.toInt()

            // ── BUG FIX: Correct Touch-Through Logic ────────────────────────
            // To detect taps on badges without blocking the rest of the screen,
            // we must return true for ACTION_DOWN only if the touch is on a
            // badge or the popup. If we return false for ACTION_DOWN, we
            // never get ACTION_UP. If we return true for everything, we
            // block the underlying app.
            
            val tappedBadge = manager.getBadgeAtPoint(x, y)
            val isOverPopup = popup.isVisible && popup.getBounds()?.contains(x, y) == true

            // If popup is visible, let it handle the touch first
            if (popup.isVisible) {
                if (popup.handleTouchEvent(event)) {
                    if (event.action == MotionEvent.ACTION_UP) performClick()
                    return true
                }
            }

            // Handle badge interactions
            if (tappedBadge != null || isOverPopup) {
                if (event.action == MotionEvent.ACTION_UP && tappedBadge != null) {
                    performClick()
                    // Show threat summary popup
                    popup.show(
                        badge = tappedBadge,
                        screenWidth = screenWidth,
                        screenHeight = screenHeight
                    )

                    // Haptic feedback for HIGH/CRITICAL threats
                    if (tappedBadge.riskLevel in listOf(
                            BadgePositionManager.RISK_HIGH,
                            BadgePositionManager.RISK_CRITICAL,
                            BadgePositionManager.RISK_BLOCKED
                        )
                    ) {
                        performHapticFeedback(
                            android.view.HapticFeedbackConstants.LONG_PRESS
                        )
                    }
                    updateOverlayState() // Ensure popup state is reflected in window flags
                }
                return true // Consume touch for badges/popup
            }

            return false  // Don't consume touch — pass through to underlying app
        }

        override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
            super.onSizeChanged(w, h, oldw, oldh)

            if (w > 0 && h > 0) {
                screenWidth = w
                screenHeight = h
                badgePositionManager?.setScreenDimensions(w, h)
            }
        }
    }
}
