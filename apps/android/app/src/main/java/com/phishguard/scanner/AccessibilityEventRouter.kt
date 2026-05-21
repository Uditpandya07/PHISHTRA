package com.phishguard.scanner

import android.view.accessibility.AccessibilityEvent
import android.util.Log
import android.accessibilityservice.AccessibilityService

/**
 * Deterministic router for Accessibility Events.
 * Splits incoming events into dedicated pipelines:
 * 1. Positional Pipeline: Zero-latency path for coordinate sync.
 * 2. Scanning Pipeline: Debounced path for content analysis.
 * 
 * AGENT_ANDROID — Sprint 18: Pipeline Decoupling (S18-T3)
 */
class AccessibilityEventRouter(
    private val service: AccessibilityService,
    private var syncEngine: RealtimeOverlaySyncEngine?,
    private val clickIntercepter: (AccessibilityEvent, String) -> Unit,
    private val scanningDebouncer: (AccessibilityEvent) -> Unit,
    private val packageFilter: (String) -> Boolean
) {
    private val TAG = "AccessibilityRouter"
    private var lastSpatialRefreshMs = 0L
    private val spatialDebounceHandler = android.os.Handler(android.os.Looper.getMainLooper())
    private val spatialDebounceRunnable = Runnable {
        syncEngine?.handlePositionalSnapshots(
            AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED,
            collectSpatialSnapshots()
        )
    }

    /**
     * Routes an incoming accessibility event to the correct pipeline.
     */
    fun route(event: AccessibilityEvent) {
        // 0. COMMON FILTERING (Package exclusions, sensitive apps, etc.)
        val eventPackageName = event.packageName?.toString() ?: ""
        if (!packageFilter(eventPackageName)) {
            val myPackageName = service.packageName
            
            // If the event is from our own package, but we are not the active window, do NOT clear overlays.
            // This prevents the overlay window's own creation/update events from clearing itself.
            val rootNode = try { service.rootInActiveWindow } catch (e: Exception) { null }
            val activePackage = rootNode?.packageName?.toString()
            rootNode?.recycle()
            
            if (eventPackageName == myPackageName && activePackage != myPackageName) {
                return
            }

            // When switching to an excluded or sensitive package, clear any visible threat overlays immediately
            if (activePackage != null && !packageFilter(activePackage)) {
                ThreatBadgeOverlayService.instance?.handleClearAll()
            }
            return
        }

        val packageName = event.packageName?.toString() ?: ""

        // Dynamically initialize syncEngine if it was null during service startup
        if (syncEngine == null) {
            val overlayService = ThreatBadgeOverlayService.instance
            val positionManager = overlayService?.badgePositionManager
            if (overlayService != null && positionManager != null) {
                syncEngine = RealtimeOverlaySyncEngine(overlayService, positionManager)
                Log.i(TAG, "Sync engine dynamically initialized in router")
            }
        }

        // 1. CLICK INTERCEPTION (Immediate Response)
        if (event.eventType == AccessibilityEvent.TYPE_VIEW_CLICKED) {
            clickIntercepter(event, packageName)
        }

        // 2. POSITIONAL PIPELINE (Deterministic Hot Path)
        // This path MUST NEVER: debounce, scan, batch, or await JNI/network.
        if (isPositionalEvent(event)) {
            val now = System.currentTimeMillis()
            val minIntervalMs = when (event.eventType) {
                AccessibilityEvent.TYPE_VIEW_SCROLLED -> 32L
                AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED -> 80L
                else -> 0L
            }
            
            if (minIntervalMs > 0 && now - lastSpatialRefreshMs < minIntervalMs) {
                // Event is too frequent, schedule it for later to avoid dropping the final state
                spatialDebounceHandler.removeCallbacks(spatialDebounceRunnable)
                spatialDebounceHandler.postDelayed(spatialDebounceRunnable, minIntervalMs)
            } else {
                // Process immediately and clear any pending scheduled callbacks
                spatialDebounceHandler.removeCallbacks(spatialDebounceRunnable)
                lastSpatialRefreshMs = now
                syncEngine?.handlePositionalSnapshots(
                    event.eventType,
                    collectSpatialSnapshots()
                )
            }
        }

        // 3. SCANNING PIPELINE (Async Content Path)
        // This path handles content extraction and threat scanning.
        if (isScanningEvent(event)) {
            scanningDebouncer(event)
        }
    }

    private fun isPositionalEvent(event: AccessibilityEvent): Boolean {
        return event.eventType == AccessibilityEvent.TYPE_VIEW_SCROLLED ||
               event.eventType == AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED ||
               event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED
    }

    private fun isScanningEvent(event: AccessibilityEvent): Boolean {
        return event.eventType == AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED ||
               event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED ||
               event.eventType == AccessibilityEvent.TYPE_VIEW_CLICKED ||
               event.eventType == AccessibilityEvent.TYPE_VIEW_FOCUSED ||
               event.eventType == AccessibilityEvent.TYPE_VIEW_TEXT_CHANGED
    }

    private fun collectSpatialSnapshots(): List<RealtimeOverlaySyncEngine.SpatialSnapshot> {
        val manager = ThreatBadgeOverlayService.instance?.badgePositionManager ?: return emptyList()
        val tempRect = android.graphics.Rect()

        return manager.getAllBadges().map { badge ->
            val node = badge.nodeReference
            val refreshed = node?.refresh() ?: false
            val visible = if (node != null) {
                if (refreshed) node.isVisibleToUser else true
            } else {
                true
            }
            
            val bounds = if (refreshed) {
                node.getBoundsInScreen(tempRect)
                android.graphics.Rect(tempRect)
            } else {
                android.graphics.Rect(badge.urlBounds)
            }

            RealtimeOverlaySyncEngine.SpatialSnapshot(
                positionId = badge.positionId,
                bounds = bounds,
                isVisible = visible
            )
        }
    }
}
