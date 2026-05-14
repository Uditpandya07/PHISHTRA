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
     * Should be called when a scroll event or layout change is detected.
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
     * Should be called when the screen is idle.
     */
    fun stopSync() {
        if (isSyncRunning) {
            isSyncRunning = false
            Log.d(TAG, "Stopped real-time synchronization loop")
        }
    }

    private var lastFrameTimeNanos: Long = 0
    private val FRAME_INTERVAL_NANOS = 16_666_666L // 60fps
    private val JITTER_THRESHOLD_NANOS = 4_000_000L // 4ms jitter threshold

    private var lastEventTime = 0L
    private val SYNC_TIMEOUT_MS = 3000L

    /**
     * Handle accessibility events specifically for positional updates.
     */
    fun handlePositionalEvent(event: AccessibilityEvent) {
        lastEventTime = System.currentTimeMillis()

        when (event.eventType) {
            AccessibilityEvent.TYPE_VIEW_SCROLLED -> {
                // High-priority start of sync loop for smooth scrolling
                startSync()
            }
            AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED -> {
                // Dynamic layout update — sync immediately
                syncBadgeCoordinates()
            }
            AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED -> {
                // App switch or dialog — force immediate sync and refresh
                Log.d(TAG, "Window state changed — performing full coordinate sync")
                syncBadgeCoordinates()
            }
        }
    }

    /**
     * Choreographer frame callback.
     * Executes once per VSYNC frame (~16ms at 60Hz).
     */
    override fun doFrame(frameTimeNanos: Long) {
        if (!isSyncRunning) return

        // Check if sync should stop due to inactivity (S18-T2 optimization)
        if (System.currentTimeMillis() - lastEventTime > SYNC_TIMEOUT_MS) {
            stopSync()
            return
        }

        // Telemetry: Detect frame drops or significant jitter
        if (lastFrameTimeNanos > 0) {
            val delta = frameTimeNanos - lastFrameTimeNanos
            if (delta > FRAME_INTERVAL_NANOS + JITTER_THRESHOLD_NANOS) {
                val droppedFrames = (delta / FRAME_INTERVAL_NANOS) - 1
                if (BuildConfig.DEBUG) {
                    Log.w(TAG, "VSYNC Jitter Detected: ${delta / 1_000_000}ms (+${droppedFrames} frames)")
                }
            }
        }
        lastFrameTimeNanos = frameTimeNanos

        syncBadgeCoordinates()

        // Schedule next frame
        choreographer.postFrameCallback(this)
    }

    /**
     * Pulls fresh node bounds, computes deltas, and updates overlay positions directly.
     * This is the hot path for deterministic real-time behavior.
     */
    private fun syncBadgeCoordinates() {
        // 1. Refresh all node bounds and update positions in the manager
        positionManager.synchronizeAllBadges()

        // 2. Force an immediate overlay redraw (VSYNC aligned)
        overlayService.invalidateOverlay()
    }
}
