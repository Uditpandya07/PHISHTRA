package com.phishguard.scanner

import android.view.accessibility.AccessibilityEvent
import android.util.Log

/**
 * Deterministic router for Accessibility Events.
 * Splits incoming events into dedicated pipelines:
 * 1. Positional Pipeline: Zero-latency path for coordinate sync.
 * 2. Scanning Pipeline: Debounced path for content analysis.
 * 
 * AGENT_ANDROID — Sprint 18: Pipeline Decoupling (S18-T3)
 */
class AccessibilityEventRouter(
    private var syncEngine: RealtimeOverlaySyncEngine?,
    private val clickIntercepter: (AccessibilityEvent, String) -> Unit,
    private val scanningDebouncer: (AccessibilityEvent) -> Unit,
    private val filter: (AccessibilityEvent) -> Boolean
) {
    private val TAG = "AccessibilityRouter"

    /**
     * Routes an incoming accessibility event to the correct pipeline.
     */
    fun route(event: AccessibilityEvent) {
        // 0. COMMON FILTERING (Package exclusions, sensitive apps, etc.)
        if (!filter(event)) return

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
            syncEngine?.handlePositionalEvent(event)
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
}
