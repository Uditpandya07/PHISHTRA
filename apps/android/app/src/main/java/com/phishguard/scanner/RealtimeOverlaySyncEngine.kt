package com.phishguard.scanner

import android.util.Log
import android.view.Choreographer

/**
 * High-performance, delta-based coordinate synchronization engine.
 * Synchronizes threat badge positions with on-screen content in real-time.
 *
 * Renderer-side contract: this class only consumes immutable spatial snapshots.
 * Accessibility refresh work is performed upstream by AccessibilityEventRouter.
 */
class RealtimeOverlaySyncEngine(
    private val overlayService: ThreatBadgeOverlayService,
    private val positionManager: BadgePositionManager
) : Choreographer.FrameCallback {

    data class SpatialSnapshot(
        val positionId: String,
        val bounds: android.graphics.Rect,
        val isVisible: Boolean
    )

    private data class SpatialNode(
        val nodeId: Long,
        val targetBounds: android.graphics.Rect,
        var currentLeft: Float,
        var currentTop: Float
    )

    private val TAG = "OverlaySyncEngine"
    private var isSyncRunning = false
    private val choreographer by lazy { Choreographer.getInstance() }
    private var lastEventTime = 0L
    private val syncTimeoutMs = 3000L
    private val nodeStateTable = mutableMapOf<Long, SpatialNode>()

    fun startSync() {
        if (!isSyncRunning) {
            isSyncRunning = true
            choreographer.postFrameCallback(this)
            Log.d(TAG, "Started real-time synchronization loop")
        }
    }

    fun stopSync() {
        if (isSyncRunning) {
            isSyncRunning = false
            Log.d(TAG, "Stopped real-time synchronization loop")
        }
    }

    fun handlePositionalSnapshots(eventType: Int, snapshots: List<SpatialSnapshot>) {
        lastEventTime = System.currentTimeMillis()
        applySnapshots(snapshots)

        when (eventType) {
            android.view.accessibility.AccessibilityEvent.TYPE_VIEW_SCROLLED,
            android.view.accessibility.AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED -> startSync()
            android.view.accessibility.AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED -> {
                overlayService.handleClearAll()
                nodeStateTable.clear()
            }
        }
    }

    private fun applySnapshots(snapshots: List<SpatialSnapshot>) {
        val badgesById = positionManager.getAllBadges().associateBy { it.positionId }

        for (snapshot in snapshots) {
            val badge = badgesById[snapshot.positionId] ?: continue
            val nodeId = badge.positionId.hashCode().toLong()

            if (!snapshot.isVisible) {
                val oldBounds = android.graphics.Rect(badge.badgeBounds)
                positionManager.removeBadge(badge.positionId)
                nodeStateTable.remove(nodeId)
                overlayService.invalidateOverlay(oldBounds)
                continue
            }

            val state = nodeStateTable[nodeId]
            if (state == null) {
                nodeStateTable[nodeId] = SpatialNode(
                    nodeId = nodeId,
                    targetBounds = android.graphics.Rect(snapshot.bounds),
                    currentLeft = snapshot.bounds.left.toFloat(),
                    currentTop = snapshot.bounds.top.toFloat()
                )
            } else {
                state.targetBounds.set(snapshot.bounds)
            }
        }
    }

    override fun doFrame(frameTimeNanos: Long) {
        if (!isSyncRunning) return
        if (System.currentTimeMillis() - lastEventTime > syncTimeoutMs) {
            stopSync()
            return
        }

        performInterpolation()
        choreographer.postFrameCallback(this)
    }

    private fun performInterpolation() {
        val activeBadges = positionManager.getAllBadges()

        for (badge in activeBadges) {
            val nodeId = badge.positionId.hashCode().toLong()
            val state = nodeStateTable[nodeId] ?: continue
            val targetX = state.targetBounds.left.toFloat()
            val targetY = state.targetBounds.top.toFloat()
            val dx = targetX - state.currentLeft
            val dy = targetY - state.currentTop

            if (kotlin.math.abs(dx) < 0.1f && kotlin.math.abs(dy) < 0.1f) {
                state.currentLeft = targetX
                state.currentTop = targetY
                continue
            }

            state.currentLeft += dx * 0.35f
            state.currentTop += dy * 0.35f

            val interpolatedRect = android.graphics.Rect(
                state.currentLeft.toInt(),
                state.currentTop.toInt(),
                state.currentLeft.toInt() + state.targetBounds.width(),
                state.currentTop.toInt() + state.targetBounds.height()
            )

            val oldBadgeBounds = android.graphics.Rect(badge.badgeBounds)
            positionManager.updateBadgePosition(badge.positionId, interpolatedRect)
            val newBadge = positionManager.getBadge(badge.positionId) ?: continue
            overlayService.invalidateOverlay(oldBadgeBounds)
            overlayService.invalidateOverlay(newBadge.badgeBounds)
        }
    }
}
