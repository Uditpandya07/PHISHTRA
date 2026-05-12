/**
 * Battery-aware processing scheduler for adaptive power management.
 *
 * AGENT_ANDROID — Sprint 6, Task 6.2.6 (P14): Performance & Memory Optimization
 *
 * Monitors battery level via BatteryManager and adjusts processing frequency
 * to conserve battery when the device is low on power. Non-essential features
 * are paused at critical battery levels and resumed when charging or above
 * the threshold.
 *
 * Battery Level Thresholds:
 * - Normal (>20%): Full processing, standard poll interval
 * - Low (5-20%): Reduced processing frequency, increased poll interval
 * - Critical (<5%): Pause non-essential features (badge overlay, clipboard monitor)
 *
 * Features:
 * - Battery level monitoring via BatteryManager
 * - Charging state detection
 * - Configurable thresholds for low and critical battery
 * - Callback-based notification of battery state changes
 * - Thread-safe state management
 * - Listener registration for battery state transitions
 *
 * Usage:
 * ```
 * val scheduler = BatteryAwareScheduler(context)
 * scheduler.startMonitoring()
 *
 * // Check current battery state
 * when (scheduler.currentBatteryState) {
 *     BatteryState.NORMAL -> // Full processing
 *     BatteryState.LOW -> // Reduced processing
 *     BatteryState.CRITICAL -> // Pause non-essential features
 * }
 *
 * // Register for state changes
 * scheduler.addListener { newState ->
 *     when (newState) {
 *         BatteryState.CRITICAL -> pauseNonEssentialFeatures()
 *         else -> resumeFeatures()
 *     }
 * }
 *
 * scheduler.stopMonitoring()
 * ```
 */
package com.phishguard.vpn

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.Build
import android.util.Log

/**
 * Battery state levels.
 */
enum class BatteryState {
    /** Battery level > 20% — normal operation. */
    NORMAL,
    /** Battery level between 5% and 20% — reduce processing frequency. */
    LOW,
    /** Battery level < 5% — pause non-essential features. */
    CRITICAL
}

/**
 * Battery-aware processing scheduler.
 *
 * Monitors battery level and charging state, and provides callbacks
 * when the battery state changes. This allows the VPN service and
 * other components to adjust their processing frequency based on
 * available battery power.
 *
 * @param context The application context.
 * @param lowBatteryThreshold The battery percentage for low battery (default: 20).
 * @param criticalBatteryThreshold The battery percentage for critical battery (default: 5).
 */
class BatteryAwareScheduler(
    private val context: Context,
    private val lowBatteryThreshold: Int = DEFAULT_LOW_BATTERY_THRESHOLD,
    private val criticalBatteryThreshold: Int = DEFAULT_CRITICAL_BATTERY_THRESHOLD
) {
    companion object {
        private const val TAG = "BatteryAwareScheduler"

        /** Default low battery threshold: 20%. */
        const val DEFAULT_LOW_BATTERY_THRESHOLD = 20

        /** Default critical battery threshold: 5%. */
        const val DEFAULT_CRITICAL_BATTERY_THRESHOLD = 5

        /** Poll interval for low battery state (ms). */
        const val LOW_BATTERY_POLL_INTERVAL_MS = 50L

        /** Poll interval for critical battery state (ms). */
        const val CRITICAL_BATTERY_POLL_INTERVAL_MS = 100L

        /** Poll interval for normal battery state (ms). */
        const val NORMAL_BATTERY_POLL_INTERVAL_MS = 10L
    }

    /** Current battery state. */
    @Volatile
    var currentBatteryState: BatteryState = BatteryState.NORMAL
        private set

    /** Whether the device is currently charging. */
    @Volatile
    var isCharging: Boolean = false
        private set

    /** Current battery level (0-100). */
    @Volatile
    var currentBatteryLevel: Int = 100
        private set

    /** Whether monitoring is active. */
    @Volatile
    var isMonitoring: Boolean = false
        private set

    /** Registered listeners for battery state changes. */
    private val listeners = mutableListOf<(BatteryState) -> Unit>()

    /** Battery change broadcast receiver. */
    private var batteryReceiver: BroadcastReceiver? = null

    /**
     * Start monitoring battery state.
     *
     * Registers a BroadcastReceiver for ACTION_BATTERY_CHANGED to receive
     * battery level and charging state updates. The initial battery state
     * is queried immediately.
     */
    fun startMonitoring() {
        if (isMonitoring) return
        isMonitoring = true

        // Query initial battery state
        updateBatteryState()

        // Register for battery changes
        val filter = IntentFilter(Intent.ACTION_BATTERY_CHANGED)
        batteryReceiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) {
                val previousState = currentBatteryState
                updateBatteryState(intent)
                val newState = currentBatteryState

                if (newState != previousState) {
                    Log.i(TAG, "Battery state changed: $previousState -> $newState " +
                            "(level: $currentBatteryLevel%, charging: $isCharging)")
                    notifyListeners(newState)
                }
            }
        }
        context.registerReceiver(batteryReceiver, filter)

        Log.i(TAG, "Battery monitoring started: level=$currentBatteryLevel%, " +
                "charging=$isCharging, state=$currentBatteryState")
    }

    /**
     * Stop monitoring battery state.
     *
     * Unregisters the BroadcastReceiver and clears listeners.
     */
    fun stopMonitoring() {
        if (!isMonitoring) return
        isMonitoring = false

        batteryReceiver?.let {
            try {
                context.unregisterReceiver(it)
            } catch (e: Exception) {
                Log.w(TAG, "Failed to unregister battery receiver: ${e.message}")
            }
        }
        batteryReceiver = null
        listeners.clear()

        Log.i(TAG, "Battery monitoring stopped")
    }

    /**
     * Get the recommended poll interval based on current battery state.
     *
     * @return Poll interval in milliseconds.
     */
    fun getRecommendedPollIntervalMs(): Long {
        return when (currentBatteryState) {
            BatteryState.NORMAL -> NORMAL_BATTERY_POLL_INTERVAL_MS
            BatteryState.LOW -> LOW_BATTERY_POLL_INTERVAL_MS
            BatteryState.CRITICAL -> CRITICAL_BATTERY_POLL_INTERVAL_MS
        }
    }

    /**
     * Check if non-essential features should be paused.
     *
     * Non-essential features include:
     * - Threat badge overlay
     * - Clipboard monitoring
     * - Screen monitoring (if not threat-only mode)
     *
     * @return true if non-essential features should be paused.
     */
    fun shouldPauseNonEssentialFeatures(): Boolean {
        return currentBatteryState == BatteryState.CRITICAL && !isCharging
    }

    /**
     * Check if processing frequency should be reduced.
     *
     * @return true if processing should be reduced.
     */
    fun shouldReduceProcessing(): Boolean {
        return (currentBatteryState == BatteryState.LOW || currentBatteryState == BatteryState.CRITICAL) && !isCharging
    }

    /**
     * Add a listener for battery state changes.
     *
     * @param listener Callback invoked with the new BatteryState when it changes.
     */
    fun addListener(listener: (BatteryState) -> Unit) {
        listeners.add(listener)
    }

    /**
     * Remove a previously registered listener.
     *
     * @param listener The listener to remove.
     */
    fun removeListener(listener: (BatteryState) -> Unit) {
        listeners.remove(listener)
    }

    /**
     * Update battery state by querying the BatteryManager directly.
     */
    private fun updateBatteryState() {
        try {
            val batteryManager = context.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
            val level = batteryManager.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
            currentBatteryLevel = level.coerceIn(0, 100)

            // Check charging state
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                isCharging = batteryManager.isCharging
            } else {
                // Fallback for older API levels
                val intent = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
                val status = intent?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
                isCharging = status == BatteryManager.BATTERY_STATUS_CHARGING ||
                        status == BatteryManager.BATTERY_STATUS_FULL
            }

            currentBatteryState = determineBatteryState(currentBatteryLevel, isCharging)
        } catch (e: Exception) {
            Log.w(TAG, "Failed to query battery state: ${e.message}")
            // Default to NORMAL if we can't query
            currentBatteryState = BatteryState.NORMAL
            currentBatteryLevel = 100
        }
    }

    /**
     * Update battery state from a battery change intent.
     */
    private fun updateBatteryState(intent: Intent) {
        try {
            val level = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, 0)
            val scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, 100)
            currentBatteryLevel = (level * 100 / scale).coerceIn(0, 100)

            val status = intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
            isCharging = status == BatteryManager.BATTERY_STATUS_CHARGING ||
                    status == BatteryManager.BATTERY_STATUS_FULL

            currentBatteryState = determineBatteryState(currentBatteryLevel, isCharging)
        } catch (e: Exception) {
            Log.w(TAG, "Failed to parse battery intent: ${e.message}")
        }
    }

    /**
     * Determine the battery state based on level and charging status.
     *
     * If the device is charging, the state is always NORMAL regardless
     * of battery level, since power is available.
     */
    private fun determineBatteryState(level: Int, charging: Boolean): BatteryState {
        if (charging) return BatteryState.NORMAL
        return when {
            level <= criticalBatteryThreshold -> BatteryState.CRITICAL
            level <= lowBatteryThreshold -> BatteryState.LOW
            else -> BatteryState.NORMAL
        }
    }

    /**
     * Notify all registered listeners of a battery state change.
     */
    private fun notifyListeners(newState: BatteryState) {
        val snapshot = synchronized(listeners) {
            listeners.toList()
        }
        for (listener in snapshot) {
            try {
                listener(newState)
            } catch (e: Exception) {
                Log.e(TAG, "Battery state listener threw exception: ${e.message}")
            }
        }
    }
}
