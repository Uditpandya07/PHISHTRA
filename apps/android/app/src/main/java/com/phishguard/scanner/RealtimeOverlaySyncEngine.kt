package com.phishguard.scanner

import android.view.Choreographer
import android.util.Log
import android.view.accessibility.AccessibilityEvent
import com.phishguard.BuildConfig

/**
 * High-performance, delta-based coordinate synchronization engine.
 * Synchronizes threat badge positions with on-screen content in real-time.
 * 
 * AGENT_ANDROID — Sprint 18: Real-time overlay stabilization (S18-T2)
 */
class RealtimeOverlaySyncEngine(
    private val overlayService: ThreatBadgeOverlayService,
    private val positionManager: BadgePositionManager
) : Choreographer.FrameCallback {

    private val TAG = "OverlaySyncEngine"
    private var isSyncRunning = false
    private val choreographer by lazy { Choreographer.getInstance() }

    /**
     * Start the real-time synchronization loop.
     */
    fun startSync() {
        if (!isSyncRunning) {
            isSyncRunning = true
            choreographer.postFrameCallback(this)
            Log.d(TAG, "Started real-time synchronization loop")
        }
    }

    /**
     * Stop the synchronization loop.
     */
    fun stopSync() {
        if (isSyncRunning) {
            isSyncRunning = false
            Log.d(TAG, "Stopped real-time synchronization loop")
        }
    }

    private var lastEventTime = 0L
    private val SYNC_TIMEOUT_MS = 3000L

    /**
     * Handle accessibility events specifically for positional updates.
     * Issue 2: node.refresh() is ONLY called here, never in doFrame().
     */
    fun handlePositionalEvent(event: AccessibilityEvent) {
        lastEventTime = System.currentTimeMillis()

        when (event.eventType) {
            AccessibilityEvent.TYPE_VIEW_SCROLLED -> {
                // High-priority: refresh coordinates immediately on scroll
                refreshNodeTargets()
                startSync()
            }
            AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED -> {
                // Refresh coordinates on layout change
                refreshNodeTargets()
                startSync()
            }
            AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED -> {
                // App switched — badges from previous app must be removed NOW
                overlayService.handleClearAll()
                refreshNodeTargets()
            }
        }
    }

    /**
     * Internal state for spatial tracking.
     * Uses targetBounds for the "ideal" position and currentX/Y for interpolation.
     */
    private data class SpatialNode(
        val nodeId: Long,
        val targetBounds: android.graphics.Rect,
        var currentLeft: Float,
        var currentTop: Float
    )

    private val nodeStateTable = mutableMapOf<Long, SpatialNode>()

    /**
     * Refreshes all active node bounds.
     * PRIORITY 2: AccessibilityNodeInfo.refresh() is expensive; called OUTSIDE doFrame.
     */
    private fun refreshNodeTargets() {
        val activeBadges = positionManager.getAllBadges()
        val tempRect = android.graphics.Rect()
        
        for (badge in activeBadges) {
            val node = badge.nodeReference
            if (node == null || !node.refresh() || !node.isVisibleToUser) {
                val oldBounds = android.graphics.Rect(badge.badgeBounds)
                positionManager.removeBadge(badge.positionId)
                if (node != null) {
                    val nodeId = System.identityHashCode(node).toLong()
                    nodeStateTable.remove(nodeId)
                }
                overlayService.invalidateOverlay(oldBounds)
                continue
            }
            
            node.getBoundsInScreen(tempRect)
            val nodeId = System.identityHashCode(node).toLong()
            
            val state = nodeStateTable[nodeId]
            if (state == null) {
                nodeStateTable[nodeId] = SpatialNode(
                    nodeId = nodeId,
                    targetBounds = android.graphics.Rect(tempRect),
                    currentLeft = tempRect.left.toFloat(),
                    currentTop = tempRect.top.toFloat()
                )
            } else {
                state.targetBounds.set(tempRect)
            }
        }
    }

    /**
     * Choreographer frame callback.
     * PRIORITY 4: Frame callback ONLY applies already-computed/refreshed coordinates.
     */
    override fun doFrame(frameTimeNanos: Long) {
        if (!isSyncRunning) return

        // Timeout check
        if (System.currentTimeMillis() - lastEventTime > SYNC_TIMEOUT_MS) {
            stopSync()
            return
        }

        performInterpolation()

        // Schedule next frame
        choreographer.postFrameCallback(this)
    }

    /**
     * Performs low-pass interpolation towards target coordinates.
     * PRIORITY 1: Removed predictive extrapolation; replaced with stability-focused interpolation.
     */
    private fun performInterpolation() {
        val activeBadges = positionManager.getAllBadges()
        var totalChanges = 0
        
        for (badge in activeBadges) {
            val node = badge.nodeReference ?: continue
            val nodeId = System.identityHashCode(node).toLong()
            val state = nodeStateTable[nodeId] ?: continue
            
            val targetX = state.targetBounds.left.toFloat()
            val targetY = state.targetBounds.top.toFloat()
            
            val dx = targetX - state.currentLeft
            val dy = targetY - state.currentTop
            
            // Convergence threshold to stop invalidating when "close enough"
            if (Math.abs(dx) < 0.1f && Math.abs(dy) < 0.1f) {
                state.currentLeft = targetX
                state.currentTop = targetY
                continue
            }
            
            // PRIORITY 1: Smoothed direct synchronization (low-pass)
            // newX = oldX + ((targetX - oldX) * 0.35f)
            state.currentLeft += dx * 0.35f
            state.currentTop += dy * 0.35f
            
            val interpolatedRect = android.graphics.Rect(
                state.currentLeft.toInt(),
                state.currentTop.toInt(),
                state.currentLeft.toInt() + state.targetBounds.width(),
                state.currentTop.toInt() + state.targetBounds.height()
            )
            
            // PRIORITY 4: Per-badge dirty rect invalidation
            val oldBadgeBounds = android.graphics.Rect(badge.badgeBounds)
            positionManager.updateBadgePosition(badge.positionId, interpolatedRect)
            val newBadge = positionManager.getBadge(badge.positionId)
            
            if (newBadge != null) {
                overlayService.invalidateOverlay(oldBadgeBounds)
                overlayService.invalidateOverlay(newBadge.badgeBounds)
                totalChanges++
            }
        }

        // If nothing moved after interpolation, we could potentially stopSync early
        // but we rely on SYNC_TIMEOUT_MS for simplicity as per requirements.
    }
}
