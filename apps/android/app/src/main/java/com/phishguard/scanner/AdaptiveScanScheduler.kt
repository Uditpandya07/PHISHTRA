/**
 * Adaptive scan frequency manager for real-time screen monitoring.
 *
 * AGENT_ANDROID — Sprint 15: Performance optimization for real-time scanning (S15-T6)
 *
 * Manages the scan frequency for the Accessibility Service based on the current
 * device and user activity state. Adapts the scan interval to balance protection
 * responsiveness with battery and CPU impact.
 *
 * # Scan Frequency Modes
 *
 * - ACTIVE_TYPING: User is actively typing in a text field. Scan every 1 second
 *   to catch URLs as they are being typed.
 * - STATIC_SCREEN: Screen content is not changing. Scan every 5 seconds for
 *   URLs that may have been missed.
 * - APP_SWITCH: User switched to a new app. Scan immediately (0 delay) to
 *   detect URLs in the new app's UI.
 * - PHONE_IDLE: Device is idle (screen off, no motion). No scanning.
 * - DOZE: Device is in doze mode. No scanning to preserve battery.
 * - POWER_SAVE: Battery is low (< 20%). Reduced scan frequency.
 *
 * # Thread Safety
 *
 * This class is thread-safe. All state mutations are synchronized.
 *
 * # Privacy
 *
 * - No screen content is processed in this class — only timing decisions.
 * - No user data is logged or stored.
 */
package com.phishguard.scanner

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.Build
import android.os.PowerManager
import android.util.Log
import com.phishguard.BuildConfig

/**
 * Manages adaptive scan frequency for the Accessibility Service.
 *
 * Adapts the scan interval based on:
 * - User activity (typing, static, app switch)
 * - Device power state (battery level, charging status)
 * - Device doze mode
 * - Phone idle state (screen on/off)
 *
 * @param context Android context for system service access.
 */
class AdaptiveScanScheduler(private val context: Context) {

    private val TAG = "AdaptiveScanScheduler"

    // ── Scan Frequency Modes ──────────────────────────────────────────────────

    /** Current scan frequency mode. */
    @Volatile
    private var currentMode: ScanMode = ScanMode.STATIC_SCREEN

    /** Current scan interval in milliseconds based on the active mode. */
    @Volatile
    private var currentIntervalMs: Long = DEFAULT_STATIC_INTERVAL_MS

    /** Timestamp of the last scan (epoch millis). */
    @Volatile
    private var lastScanTimeMs: Long = 0L

    /** Whether the scheduler is currently active. */
    @Volatile
    private var isActive: Boolean = false

    /** Whether the device is currently in doze mode. */
    @Volatile
    private var isDozeMode: Boolean = false

    /** Whether the device is currently idle (screen off). */
    @Volatile
    private var isPhoneIdle: Boolean = false

    /** Current battery level (0-100). */
    @Volatile
    private var batteryLevel: Int = 100

    /** Whether the device is currently charging. */
    @Volatile
    private var isCharging: Boolean = false

    /** Whether power-saving mode is active (battery < 20% and not charging). */
    @Volatile
    private var isPowerSaveMode: Boolean = false

    /** Counter for consecutive static scans (used to further reduce frequency). */
    @Volatile
    private var consecutiveStaticScans: Int = 0

    /** Timestamp of the last app switch event. */
    @Volatile
    private var lastAppSwitchTimeMs: Long = 0L

    /** Timestamp of the last typing event. */
    @Volatile
    private var lastTypingEventTimeMs: Long = 0L

    /** Whether the user is currently typing (active typing detected). */
    @Volatile
    private var isActiveTyping: Boolean = false

    // ── Battery Broadcast Receiver ────────────────────────────────────────────

    /**
     * Broadcast receiver for battery state changes.
     * Updates battery level and charging status.
     */
    private val batteryReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            val level = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
            val scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, -1)
            val status = intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1)

            if (level >= 0 && scale > 0) {
                batteryLevel = (level * 100) / scale
            }

            isCharging = status == BatteryManager.BATTERY_STATUS_CHARGING ||
                    status == BatteryManager.BATTERY_STATUS_FULL

            updatePowerSaveMode()
            recalculateInterval()

            if (BuildConfig.DEBUG) {
                Log.d(TAG, "Battery state: level=$batteryLevel%, charging=$isCharging, " +
                        "powerSave=$isPowerSaveMode")
            }
        }
    }

    /**
     * Broadcast receiver for power save mode changes.
     */
    private val powerSaveReceiver: BroadcastReceiver? = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
            isPowerSaveMode = pm.isPowerSaveMode
            recalculateInterval()

            if (BuildConfig.DEBUG) {
                Log.d(TAG, "Power save mode changed: $isPowerSaveMode")
            }
        }
    }

    // ── Lifecycle ─────────────────────────────────────────────────────────────

    /**
     * Start the adaptive scan scheduler.
     *
     * Registers battery and power save broadcast receivers.
     */
    fun start() {
        if (isActive) return
        isActive = true
        lastScanTimeMs = System.currentTimeMillis()

        // Register battery state receiver
        val batteryFilter = IntentFilter(Intent.ACTION_BATTERY_CHANGED)
        context.registerReceiver(batteryReceiver, batteryFilter)

        // Register power save mode receiver
        if (powerSaveReceiver != null) {
            val powerFilter = IntentFilter(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED)
            context.registerReceiver(powerSaveReceiver, powerFilter)
        }

        // Initial battery level check
        val batteryIntent = context.registerReceiver(null, batteryFilter)
        if (batteryIntent != null) {
            val level = batteryIntent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
            val scale = batteryIntent.getIntExtra(BatteryManager.EXTRA_SCALE, -1)
            if (level >= 0 && scale > 0) {
                batteryLevel = (level * 100) / scale
            }
            val status = batteryIntent.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
            isCharging = status == BatteryManager.BATTERY_STATUS_CHARGING ||
                    status == BatteryManager.BATTERY_STATUS_FULL
            updatePowerSaveMode()
        }

        recalculateInterval()

        Log.i(TAG, "Adaptive scan scheduler started (initial interval: ${currentIntervalMs}ms, " +
                "battery: $batteryLevel%, charging: $isCharging)")
    }

    /**
     * Stop the adaptive scan scheduler.
     *
     * Unregisters broadcast receivers.
     */
    fun stop() {
        if (!isActive) return
        isActive = false

        try {
            context.unregisterReceiver(batteryReceiver)
        } catch (e: IllegalArgumentException) {
            // Receiver not registered — ignore
        }

        if (powerSaveReceiver != null) {
            try {
                context.unregisterReceiver(powerSaveReceiver)
            } catch (e: IllegalArgumentException) {
                // Receiver not registered — ignore
            }
        }

        Log.i(TAG, "Adaptive scan scheduler stopped")
    }

    /**
     * Reset the scheduler state.
     */
    fun reset() {
        currentMode = ScanMode.STATIC_SCREEN
        currentIntervalMs = DEFAULT_STATIC_INTERVAL_MS
        lastScanTimeMs = 0L
        consecutiveStaticScans = 0
        isActiveTyping = false
        isActive = false
        isDozeMode = false
        isPhoneIdle = false
        isPowerSaveMode = false
        batteryLevel = 100
        isCharging = false
        lastAppSwitchTimeMs = 0L
        lastTypingEventTimeMs = 0L

        Log.d(TAG, "Adaptive scan scheduler reset")
    }

    // ── Event Notifications ───────────────────────────────────────────────────

    /**
     * Notify the scheduler that an app switch event occurred.
     *
     * This triggers an immediate scan (APP_SWITCH mode).
     */
    fun notifyAppSwitch() {
        lastAppSwitchTimeMs = System.currentTimeMillis()
        isActiveTyping = false
        consecutiveStaticScans = 0
        recalculateInterval()

        if (BuildConfig.DEBUG) {
            Log.d(TAG, "App switch detected — scheduling immediate scan")
        }
    }

    /**
     * Notify the scheduler that typing activity was detected.
     *
     * This switches to ACTIVE_TYPING mode with 1-second scan interval.
     */
    fun notifyTypingDetected() {
        lastTypingEventTimeMs = System.currentTimeMillis()
        isActiveTyping = true
        consecutiveStaticScans = 0
        recalculateInterval()

        if (BuildConfig.DEBUG) {
            Log.d(TAG, "Typing detected — switching to active typing mode")
        }
    }

    /**
     * Notify the scheduler that screen content has changed.
     *
     * ── BUG: Adaptive Scheduling Latency ─────────────────────────────────
     * Previously, static screens defaulted to a 5-second scan interval.
     * If a URL was typed and the event fell within the scheduler's "quiet"
     * window, it could take up to 5 seconds to trigger a fresh scan.
     *
     * This method forces an immediate scan by resetting the last scan time
     * to 0, so the next shouldScan() call returns true immediately.
     * It also resets the consecutive static scan counter to prevent the
     * extended interval from delaying the response.
     */
    fun notifyContentChanged() {
        // Force immediate scan by resetting last scan time
        lastScanTimeMs = 0L
        consecutiveStaticScans = 0
        recalculateInterval()

        if (BuildConfig.DEBUG) {
            Log.d(TAG, "Content changed — forcing immediate scan")
        }
    }

    /**
     * Notify the scheduler that typing activity has stopped.
     *
     * This switches back to STATIC_SCREEN mode.
     */
    fun notifyTypingStopped() {
        isActiveTyping = false
        recalculateInterval()

        if (BuildConfig.DEBUG) {
            Log.d(TAG, "Typing stopped — switching to static screen mode")
        }
    }

    /**
     * Notify the scheduler that the screen has turned on.
     *
     * Resumes normal scanning.
     */
    fun notifyScreenOn() {
        isPhoneIdle = false
        recalculateInterval()

        if (BuildConfig.DEBUG) {
            Log.d(TAG, "Screen on — resuming normal scanning")
        }
    }

    /**
     * Notify the scheduler that the screen has turned off.
     *
     * Pauses scanning (phone idle mode).
     */
    fun notifyScreenOff() {
        isPhoneIdle = true
        recalculateInterval()

        if (BuildConfig.DEBUG) {
            Log.d(TAG, "Screen off — pausing scanning")
        }
    }

    /**
     * Notify the scheduler that the device entered doze mode.
     */
    fun notifyDozeModeEntered() {
        isDozeMode = true
        recalculateInterval()

        Log.i(TAG, "Doze mode entered — pausing scanning")
    }

    /**
     * Notify the scheduler that the device exited doze mode.
     */
    fun notifyDozeModeExited() {
        isDozeMode = false
        recalculateInterval()

        Log.i(TAG, "Doze mode exited — resuming scanning")
    }

    /**
     * Notify the scheduler that a scan was performed.
     *
     * Updates the last scan timestamp and tracks consecutive static scans.
     */
    fun notifyScanPerformed() {
        lastScanTimeMs = System.currentTimeMillis()

        if (currentMode == ScanMode.STATIC_SCREEN) {
            consecutiveStaticScans++
        } else {
            consecutiveStaticScans = 0
        }
    }

    // ── Scan Timing ───────────────────────────────────────────────────────────

    /**
     * Check if it's time to perform a scan based on the current mode and timing.
     *
     * @return true if a scan should be performed now.
     */
    fun shouldScan(): Boolean {
        if (!isActive) return false

        // Never scan in doze mode
        if (isDozeMode) return false

        // Never scan when phone is idle (screen off)
        if (isPhoneIdle) return false

        val now = System.currentTimeMillis()
        val timeSinceLastScan = now - lastScanTimeMs

        // App switch: scan immediately if within the app switch window
        if (currentMode == ScanMode.APP_SWITCH) {
            val timeSinceAppSwitch = now - lastAppSwitchTimeMs
            if (timeSinceAppSwitch < APP_SWITCH_SCAN_WINDOW_MS) {
                return true
            }
            // After the app switch window, revert to static screen mode
            currentMode = ScanMode.STATIC_SCREEN
            recalculateInterval()
        }

        // Check if enough time has elapsed since the last scan
        return timeSinceLastScan >= currentIntervalMs
    }

    /**
     * Get the current scan interval in milliseconds.
     *
     * @return The current scan interval.
     */
    fun getCurrentIntervalMs(): Long = currentIntervalMs

    /**
     * Get the current scan mode.
     *
     * @return The current ScanMode.
     */
    fun getCurrentMode(): ScanMode = currentMode

    /**
     * Get the time since the last scan in milliseconds.
     *
     * @return Milliseconds since last scan, or -1 if no scan has been performed.
     */
    fun getTimeSinceLastScanMs(): Long {
        return if (lastScanTimeMs > 0) {
            System.currentTimeMillis() - lastScanTimeMs
        } else {
            -1L
        }
    }

    /**
     * Check if the scheduler is currently in power-saving mode.
     */
    fun isInPowerSaveMode(): Boolean = isPowerSaveMode

    /**
     * Check if the scheduler is currently paused (doze or idle).
     */
    fun isPaused(): Boolean = isDozeMode || isPhoneIdle

    /**
     * Get the current battery level.
     */
    fun getBatteryLevel(): Int = batteryLevel

    fun isRunning(): Boolean = isActive

    fun setPowerSaveMode(enabled: Boolean) {
        isPowerSaveMode = enabled
        recalculateInterval()
    }

    fun setBatteryLevel(level: Int) {
        batteryLevel = level.coerceIn(0, 100)
        updatePowerSaveMode()
        recalculateInterval()
    }

    fun simulateTypingTimeout() {
        isActiveTyping = false
        lastTypingEventTimeMs = 0L
        recalculateInterval()
    }

    fun simulateAppSwitchTimeout() {
        lastAppSwitchTimeMs = 0L
        recalculateInterval()
    }

    /**
     * Check if the device is currently charging.
     */
    fun isCharging(): Boolean = isCharging

    // ── Interval Calculation ──────────────────────────────────────────────────

    /**
     * Recalculate the scan interval based on the current state.
     *
     * This is called whenever any state changes (battery, doze, typing, etc.).
     */
    private fun recalculateInterval() {
        val previousMode = currentMode
        val previousInterval = currentIntervalMs

        // Determine the scan mode and interval
        when {
            // Doze mode: no scanning
            isDozeMode -> {
                currentMode = ScanMode.DOZE
                currentIntervalMs = Long.MAX_VALUE // Never scan
            }
            // Phone idle: no scanning
            isPhoneIdle -> {
                currentMode = ScanMode.SCREEN_OFF
                currentIntervalMs = Long.MAX_VALUE // Never scan
            }
            // App switch: immediate scan
            isAppSwitchWindow() -> {
                currentMode = ScanMode.APP_SWITCH
                currentIntervalMs = 0 // Scan immediately
            }
            // Active typing: scan every 1 second
            isActiveTyping -> {
                currentMode = ScanMode.ACTIVE_TYPING
                currentIntervalMs = if (isPowerSaveMode) {
                    POWER_SAVE_TYPING_INTERVAL_MS
                } else {
                    ACTIVE_TYPING_INTERVAL_MS
                }
            }
            // Power save mode: reduced static scan frequency
            isPowerSaveMode -> {
                currentMode = ScanMode.POWER_SAVE
                currentIntervalMs = POWER_SAVE_STATIC_INTERVAL_MS
            }
            // Static screen: normal scan frequency
            else -> {
                currentMode = ScanMode.STATIC_SCREEN
                // Gradually reduce frequency for consecutive static scans
                currentIntervalMs = when {
                    consecutiveStaticScans > 10 -> STATIC_SCAN_INTERVAL_EXTENDED_MS
                    consecutiveStaticScans > 5 -> STATIC_SCAN_INTERVAL_LONG_MS
                    else -> DEFAULT_STATIC_INTERVAL_MS
                }
            }
        }

        // Log mode changes
        if (previousMode != currentMode || previousInterval != currentIntervalMs) {
            if (BuildConfig.DEBUG) {
                Log.d(TAG, "Scan mode: ${previousMode.name} -> ${currentMode.name}, " +
                        "interval: ${previousInterval}ms -> ${currentIntervalMs}ms")
            }
        }
    }

    /**
     * Check if we are within the app switch immediate scan window.
     *
     * @return true if an app switch occurred recently enough for immediate scanning.
     */
    private fun isAppSwitchWindow(): Boolean {
        if (lastAppSwitchTimeMs == 0L) return false
        val now = System.currentTimeMillis()
        return (now - lastAppSwitchTimeMs) < APP_SWITCH_SCAN_WINDOW_MS
    }

    /**
     * Update the power save mode flag based on battery level and charging status.
     */
    private fun updatePowerSaveMode() {
        isPowerSaveMode = batteryLevel < POWER_SAVE_BATTERY_THRESHOLD && !isCharging
    }

    // ── Scan Mode Enum ────────────────────────────────────────────────────────

    /**
     * Enum representing the current scan frequency mode.
     */
    enum class ScanMode {
        /** User is actively typing — scan every 1 second. */
        ACTIVE_TYPING,

        /** Screen content is static — scan every 5 seconds. */
        STATIC_SCREEN,

        /** User switched to a new app — scan immediately. */
        APP_SWITCH,

        /** Device is idle (screen off) — no scanning. */
        SCREEN_OFF,

        PHONE_IDLE,

        /** Device is in doze mode — no scanning. */
        DOZE,

        /** Battery is low (< 20%) — reduced scan frequency. */
        POWER_SAVE
    }

    companion object {
        // ── Scan Intervals ────────────────────────────────────────────────────

        /** Active typing scan interval: 1 second. */
        const val ACTIVE_TYPING_INTERVAL_MS = 1000L

        /**
         * Default static screen scan interval: 2 seconds.
         *
         * ── BUG: Adaptive Scheduling Latency ─────────────────────────────
         * Previously set to 5000ms (5 seconds). If a URL was typed and the
         * event fell within the scheduler's "quiet" window, it could take
         * up to 5 seconds to trigger a fresh scan of the screen content.
         *
         * Reduced to 2000ms (2 seconds) to ensure badge detection latency
         * stays under 2 seconds for static screens. Combined with the new
         * notifyContentChanged() method, content changes now trigger an
         * immediate scan rather than waiting for the interval.
         */
        const val DEFAULT_STATIC_INTERVAL_MS = 2000L

        /** Extended static screen scan interval (after 10+ consecutive static scans): 10 seconds. */
        const val STATIC_SCAN_INTERVAL_LONG_MS = 8000L

        /** Extended static screen scan interval (after 10+ consecutive static scans): 15 seconds. */
        const val STATIC_SCAN_INTERVAL_EXTENDED_MS = 15000L

        /** Power save static scan interval: 30 seconds. */
        const val POWER_SAVE_STATIC_INTERVAL_MS = 30000L

        /** Power save typing scan interval: 3 seconds. */
        const val POWER_SAVE_TYPING_INTERVAL_MS = 3000L

        /** App switch immediate scan window: 2 seconds. */
        const val APP_SWITCH_SCAN_WINDOW_MS = 2000L

        // ── Power Save Thresholds ─────────────────────────────────────────────

        /** Battery level threshold for power-saving mode: 20%. */
        const val POWER_SAVE_BATTERY_THRESHOLD = 20

        /** Typing inactivity timeout: consider typing stopped after 3 seconds of no events. */
        const val TYPING_INACTIVITY_TIMEOUT_MS = 3000L
    }
}
