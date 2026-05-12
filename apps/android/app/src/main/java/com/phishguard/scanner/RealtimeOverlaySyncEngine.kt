package com.phishguard.scanner

import android.view.Choreographer
import android.view.accessibility.AccessibilityEvent

class RealtimeOverlaySyncEngine(
    private val badgePositionManager: BadgePositionManager,
    private val overlayService: ThreatBadgeOverlayService
) {
    private var isSyncing = false
    private val frameCallback = object : Choreographer.FrameCallback {
        override fun doFrame(frameTimeNanos: Long) {
            syncBadgeCoordinates()
            if (isSyncing) {
                Choreographer.getInstance().postFrameCallback(this)
            }
        }
    }

    fun startSync() {
        if (!isSyncing) {
            isSyncing = true
            Choreographer.getInstance().postFrameCallback(frameCallback)
        }
    }

    fun stopSync() {
        isSyncing = false
        Choreographer.getInstance().removeFrameCallback(frameCallback)
    }

    fun onAccessibilityEvent(event: AccessibilityEvent) {
        if (event.eventType == AccessibilityEvent.TYPE_VIEW_SCROLLED ||
            event.eventType == AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED) {
            // Force immediate sync without triggering full content scan
            syncBadgeCoordinates()
        }
    }

    private fun syncBadgeCoordinates() {
        // Calculate coordinate deltas based on NodeTreeDiffer and update BadgePositionManager
        // For now, trigger overlay view invalidation directly
        overlayService.invalidateOverlay()
    }
}
