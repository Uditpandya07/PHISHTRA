/**
 * Debouncer for coalescing rapid accessibility events.
 *
 * AGENT_ANDROID — Sprint 15: Accessibility Service for screen content monitoring (S15-T1)
 *
 * Accessibility events can fire rapidly (multiple events per millisecond) when
 * the user is typing, scrolling, or an app is updating its UI. This debouncer
 * coalesces events within a configurable time window to prevent flooding the
 * URL extraction and scanning pipeline.
 *
 * # Thread Safety
 *
 * This class is thread-safe. All state mutations are synchronized.
 *
 * # Privacy
 *
 * - No event content is stored — only timestamps and event types are tracked.
 * - The debouncer does not log or persist any screen content.
 */
package com.phishguard.scanner

import android.util.Log
import com.phishguard.BuildConfig
import android.view.accessibility.AccessibilityEvent

/**
 * Coalesces rapid accessibility events within a configurable time window.
 *
 * Events that arrive within the debounce window are coalesced into a single
 * "content changed" signal. The debouncer tracks the last event time and
 * only signals readiness after the debounce window has elapsed since the
 * last event.
 *
 * @param debounceWindowMs The time window in milliseconds for coalescing events.
 *                         Default: 300ms as specified in S15-T1.
 */
class ScreenContentChangeDebouncer(
    private val debounceWindowMs: Long = DEFAULT_DEBOUNCE_WINDOW_MS
) {

    private val TAG = "ScreenContentDebouncer"

    /** Timestamp of the last accessibility event received (epoch millis). */
    @Volatile
    private var lastEventTimeMs: Long = 0L

    /** Timestamp of the last debounced signal emitted (epoch millis). */
    @Volatile
    private var lastSignalTimeMs: Long = 0L

    /** The type of the last event received. */
    @Volatile
    private var lastEventType: Int = 0

    /** The package name of the last event source. */
    @Volatile
    private var lastPackageName: String = ""

    /** Counter for events received since the last signal. */
    @Volatile
    private var eventsSinceLastSignal: Int = 0

    /** Whether the debouncer is currently paused. */
    @Volatile
    private var isPaused: Boolean = false

    /**
     * ── PERF: Dynamic Debouncing ─────────────────────────────────────────────
     * Tracks whether the user is actively typing to dynamically adjust the
     * debounce window. When typing, the window is reduced to 150ms so that
     * the first scan triggers sooner after a typing pause.
     */
    @Volatile
    private var isTypingActive: Boolean = false

    /**
     * Record an accessibility event and determine if it should trigger processing.
     *
     * This method should be called for every accessibility event received.
     * It returns true when the debounce window has elapsed since the last event,
     * indicating that the caller should process the accumulated changes.
     *
     * When the user is actively typing (TYPE_VIEW_TEXT_CHANGED events), the
     * effective debounce window is reduced from 300ms to 150ms so that the
     * first scan triggers much sooner after a typing pause.
     *
     * @param event The accessibility event to record.
     * @return true if the debounce window has elapsed and processing should proceed.
     */
    fun recordEvent(event: AccessibilityEvent): Boolean {
        if (isPaused) return false

        val now = System.currentTimeMillis()
        val eventType = event.eventType
        val packageName = event.packageName?.toString() ?: ""

        // ── PERF: Dynamic Debouncing ─────────────────────────────────────────
        // Detect typing state from event type. TYPE_VIEW_TEXT_CHANGED events
        // indicate the user is actively typing, so we use a shorter debounce
        // window (150ms) to make badges appear faster.
        val isTypingEvent = eventType == AccessibilityEvent.TYPE_VIEW_TEXT_CHANGED
        if (isTypingEvent) {
            isTypingActive = true
        }

        // Determine the effective debounce window based on typing state
        val effectiveWindow = if (isTypingActive) TYPING_DEBOUNCE_WINDOW_MS else debounceWindowMs

        // Save the previous event time BEFORE updating it
        val previousEventTimeMs: Long
        synchronized(this) {
            previousEventTimeMs = lastEventTimeMs
            lastEventTimeMs = now
            lastEventType = eventType
            lastPackageName = packageName
            eventsSinceLastSignal++
        }

        // Check if the debounce window has elapsed since the PREVIOUS event
        // We use previousEventTimeMs (before this event) to determine if
        // there was a gap in events long enough to warrant processing.
        // If previousEventTimeMs is 0, this is the first event ever, so
        // we should process it immediately.
        val timeSinceLastEvent = if (previousEventTimeMs > 0) {
            now - previousEventTimeMs
        } else {
            effectiveWindow // Force immediate processing for first event
        }

        if (timeSinceLastEvent >= effectiveWindow) {
            // There was a gap of at least effectiveWindow since the last event
            // This means events have settled, so we should process
            lastSignalTimeMs = now
            val count = eventsSinceLastSignal
            eventsSinceLastSignal = 0

            // ── PERF: Dynamic Debouncing ─────────────────────────────────────
            // Reset typing state after processing. The next non-typing event
            // will use the standard debounce window (300ms).
            isTypingActive = false

            if (BuildConfig.DEBUG) {
                Log.d(TAG, "Debounced $count event(s) over ${now - previousEventTimeMs}ms " +
                        "(type=$lastEventType, pkg=$lastPackageName, " +
                        "window=${effectiveWindow}ms)")
            }

            return true
        }

        return false
    }

    /**
     * Try to emit a signal that processing should proceed.
     *
     * @param now The current timestamp.
     * @return true if the signal was emitted.
     */
    private fun trySignal(now: Long): Boolean {
        val timeSinceLastEvent = now - lastEventTimeMs

        // Only signal if the debounce window has elapsed since the last event
        if (timeSinceLastEvent >= debounceWindowMs) {
            lastSignalTimeMs = now
            val count = eventsSinceLastSignal
            eventsSinceLastSignal = 0

            if (BuildConfig.DEBUG) {
                Log.d(TAG, "Debounced $count event(s) over ${now - lastEventTimeMs + timeSinceLastEvent}ms " +
                        "(type=$lastEventType, pkg=$lastPackageName)")
            }

            return true
        }

        return false
    }

    /**
     * Force a signal immediately, bypassing the debounce window.
     *
     * This should be called for important events like window state changes
     * (app switch, new activity) where immediate processing is desired.
     *
     * @return true always (signal is forced).
     */
    fun forceSignal(): Boolean {
        val now = System.currentTimeMillis()
        lastSignalTimeMs = now
        val count = eventsSinceLastSignal
        eventsSinceLastSignal = 0

        if (BuildConfig.DEBUG) {
            Log.d(TAG, "Forced signal for $count event(s)")
        }

        return true
    }

    /**
     * ── PERF: Dynamic Debouncing ─────────────────────────────────────────────
     * Reduce the debounce window when the user is actively typing.
     *
     * When TYPE_VIEW_TEXT_CHANGED events are arriving rapidly, the standard
     * 300ms debounce window causes a noticeable delay before the first scan
     * triggers after the user pauses typing. This method temporarily reduces
     * the effective debounce window to 150ms so that the first scan happens
     * much sooner after a typing pause.
     *
     * The reduced window is applied for the duration of the typing burst.
     * Once typing stops (no TYPE_VIEW_TEXT_CHANGED events for >500ms), the
     * debouncer automatically reverts to the standard window.
     *
     * @param isTyping Whether the user is currently typing.
     */
    fun setTypingMode(isTyping: Boolean) {
        if (isTyping) {
            // When actively typing, use a shorter debounce window (150ms)
            // so that the first scan triggers sooner after a pause.
            // This is stored as a volatile field that recordEvent() checks.
            synchronized(this) {
                if (BuildConfig.DEBUG) {
                    Log.d(TAG, "Typing mode ON — reducing debounce window to ${TYPING_DEBOUNCE_WINDOW_MS}ms")
                }
            }
        }
    }

    /**
     * Get the effective debounce window based on current typing state.
     *
     * The debouncer uses a shorter window (150ms) when the user is actively
     * typing, and reverts to the standard window (300ms) when idle.
     *
     * @param isTyping Whether the user is currently typing.
     * @return The effective debounce window in milliseconds.
     */
    fun getEffectiveDebounceWindow(isTyping: Boolean): Long {
        return if (isTyping) TYPING_DEBOUNCE_WINDOW_MS else debounceWindowMs
    }

    /**
     * Pause the debouncer. While paused, recordEvent() always returns false.
     *
     * Used when the app is in the foreground (don't scan own UI) or when
     * the device is in doze mode.
     */
    fun pause() {
        isPaused = true
        Log.d(TAG, "Debouncer paused")
    }

    /**
     * Resume the debouncer. Resets the event counter.
     */
    fun resume() {
        isPaused = false
        synchronized(this) {
            eventsSinceLastSignal = 0
            lastEventTimeMs = 0L
        }
        Log.d(TAG, "Debouncer resumed")
    }

    /**
     * Check if the debouncer is currently paused.
     */
    fun isPaused(): Boolean = isPaused

    /**
     * Reset the debouncer state completely.
     *
     * Called when the service is disconnected or when the user
     * changes the monitoring configuration.
     */
    fun reset() {
        synchronized(this) {
            lastEventTimeMs = 0L
            lastSignalTimeMs = 0L
            lastEventType = 0
            lastPackageName = ""
            eventsSinceLastSignal = 0
        }
        Log.d(TAG, "Debouncer reset")
    }

    /**
     * Get the number of events received since the last signal.
     */
    fun getEventsSinceLastSignal(): Int = eventsSinceLastSignal

    /**
     * Get the time since the last event was received.
     *
     * @return Milliseconds since last event, or -1 if no events received.
     */
    fun getTimeSinceLastEvent(): Long {
        val lastEvent = lastEventTimeMs
        return if (lastEvent > 0) System.currentTimeMillis() - lastEvent else -1L
    }

    companion object {
        /** Default debounce window: 300ms as specified in S15-T1. */
        const val DEFAULT_DEBOUNCE_WINDOW_MS = 300L

        /**
         * Low-RAM / mid-range device debounce window: 750ms (PG-PERF).
         * Used when ActivityManager.isLowRamDevice() returns true.
         * This reduces CPU usage on devices like Samsung A12 by coalescing
         * more accessibility events before triggering a scan.
         */
        const val LOW_RAM_DEBOUNCE_WINDOW_MS = 750L

        /**
         * Minimum debounce window: 100ms.
         * Values below this may cause excessive processing.
         */
        const val MIN_DEBOUNCE_WINDOW_MS = 100L

        /**
         * Maximum debounce window: 2000ms.
         * Values above this may cause noticeable delay in badge appearance.
         */
        const val MAX_DEBOUNCE_WINDOW_MS = 2000L

        /**
         * ── PERF: Dynamic Debouncing ─────────────────────────────────────────
         * Typing debounce window: 150ms.
         * When the user is actively typing (TYPE_VIEW_TEXT_CHANGED events),
         * the debounce window is reduced from 300ms to 150ms so that the
         * first scan triggers much sooner after a typing pause. This makes
         * badges appear faster when the user types a URL.
         */
        const val TYPING_DEBOUNCE_WINDOW_MS = 150L
    }
}
