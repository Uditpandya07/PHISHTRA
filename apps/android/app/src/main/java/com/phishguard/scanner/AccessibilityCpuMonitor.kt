/**
 * CPU usage monitor for accessibility service performance management.
 *
 * AGENT_ANDROID — Sprint 8: Accessibility Scanning Performance Optimization (P22, Task 8.3)
 *
 * Monitors CPU usage of the accessibility service and triggers scan frequency
 * reduction when CPU usage exceeds thresholds. This prevents the accessibility
 * service from causing UI jank or excessive battery drain.
 *
 * # Thresholds
 *
 * - NORMAL: CPU < 10% — Full scan frequency
 * - ELEVATED: CPU >= 10% for 30 seconds — Reduce scan frequency
 * - HIGH: CPU >= 20% — Pause non-critical scanning
 *
 * # How It Works
 *
 * 1. Samples CPU usage at regular intervals (default: 5 seconds).
 * 2. Tracks a sliding window of CPU samples (default: 6 samples = 30 seconds).
 * 3. If the average CPU usage exceeds the threshold for the window duration,
 *    triggers the appropriate action.
 * 4. CPU usage is checked via /proc/self/stat (process CPU time) and
 *    /proc/stat (system CPU time) for accurate per-process measurement.
 *
 * # Thread Safety
 *
 * This class is thread-safe. All state mutations are synchronized.
 *
 * # Privacy
 *
 * - Only CPU usage statistics are collected — no user data is accessed.
 * - No data is logged or persisted outside of debug builds.
 */
package com.phishguard.scanner

import android.util.Log
import com.phishguard.BuildConfig
import java.io.BufferedReader
import java.io.FileReader
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong

/**
 * Monitors CPU usage of the current process and triggers actions
 * when thresholds are exceeded.
 *
 * @param sampleIntervalMs Interval between CPU usage samples in milliseconds.
 *                         Default: 5000ms (5 seconds).
 * @param windowSize Number of samples in the sliding window for averaging.
 *                   Default: 6 (30 seconds at 5s intervals).
 * @param elevatedThreshold CPU usage percentage that triggers ELEVATED state.
 *                          Default: 10.0f.
 * @param highThreshold CPU usage percentage that triggers HIGH state.
 *                      Default: 20.0f.
 */
class AccessibilityCpuMonitor(
    private val sampleIntervalMs: Long = DEFAULT_SAMPLE_INTERVAL_MS,
    private val windowSize: Int = DEFAULT_WINDOW_SIZE,
    private val elevatedThreshold: Float = DEFAULT_ELEVATED_THRESHOLD,
    private val highThreshold: Float = DEFAULT_HIGH_THRESHOLD
) {

    private val TAG = "AccessibilityCpuMonitor"

    /**
     * CPU usage state.
     */
    enum class CpuState {
        /** CPU usage is below elevated threshold — normal operation. */
        NORMAL,

        /** CPU usage has exceeded elevated threshold for the window duration. */
        ELEVATED,

        /** CPU usage has exceeded high threshold — pause non-critical scanning. */
        HIGH
    }

    /**
     * Callback interface for CPU state changes.
     */
    fun interface CpuStateCallback {
        /**
         * Called when the CPU state changes.
         *
         * @param newState The new CPU state.
         * @param averageCpuUsage The average CPU usage over the window.
         */
        fun onCpuStateChanged(newState: CpuState, averageCpuUsage: Float)
    }

    /**
     * Callback interface for high CPU events.
     */
    fun interface HighCpuEventCallback {
        /**
         * Called when a high CPU event is logged.
         *
         * @param cpuUsage The CPU usage at the time of the event.
         * @param durationMs How long the CPU has been elevated/high.
         */
        fun onHighCpuEvent(cpuUsage: Float, durationMs: Long)
    }

    /** Current CPU state. */
    private val currentState = AtomicInteger(CpuState.NORMAL.ordinal)

    /** Whether the monitor is running. */
    private val isRunning = AtomicBoolean(false)

    /** Scheduler for periodic CPU sampling. */
    private val scheduler: ScheduledExecutorService =
        Executors.newSingleThreadScheduledExecutor { r ->
            Thread(r, "AccessibilityCpuMonitor").apply {
                isDaemon = true
            }
        }

    /** Future for the sampling task. */
    private var samplingFuture: ScheduledFuture<*>? = null

    /** Sliding window of CPU usage samples. */
    private val cpuSamples = mutableListOf<Float>()

    /** Timestamp when the current elevated/high state started. */
    private var stateStartTimeMs: Long = 0L

    /** Total number of high CPU events logged. */
    private val totalHighCpuEvents = AtomicInteger(0)

    /** Total time spent in elevated/high state (ms). */
    private val totalElevatedTimeMs = AtomicLong(0)

    /** Timestamp of the last CPU sample. */
    private var lastSampleTimeMs: Long = 0L

    /** Previous process CPU time (from /proc/self/stat). */
    private var prevProcessCpuTime: Long = 0L

    /** Previous system CPU time (from /proc/stat). */
    private var prevSystemCpuTime: Long = 0L

    /** State change callback. */
    @Volatile
    private var stateCallback: CpuStateCallback? = null

    /** High CPU event callback. */
    @Volatile
    private var highCpuCallback: HighCpuEventCallback? = null

    // ── Lifecycle ──────────────────────────────────────────────────────────────

    /**
     * Start the CPU monitor.
     *
     * @param stateCallback Callback for CPU state changes.
     * @param highCpuCallback Callback for high CPU events.
     */
    fun start(
        stateCallback: CpuStateCallback? = null,
        highCpuCallback: HighCpuEventCallback? = null
    ) {
        if (isRunning.getAndSet(true)) return

        this.stateCallback = stateCallback
        this.highCpuCallback = highCpuCallback

        // Initialize baseline CPU times
        val (processTime, systemTime) = readCpuTimes()
        prevProcessCpuTime = processTime
        prevSystemCpuTime = systemTime
        lastSampleTimeMs = System.currentTimeMillis()

        // Start periodic sampling
        samplingFuture = scheduler.scheduleWithFixedDelay(
            { sampleCpuUsage() },
            sampleIntervalMs,
            sampleIntervalMs,
            TimeUnit.MILLISECONDS
        )

        Log.i(TAG, "CPU monitor started (interval=${sampleIntervalMs}ms, " +
                "window=${windowSize}samples, elevated=${elevatedThreshold}%, high=${highThreshold}%)")
    }

    /**
     * Stop the CPU monitor.
     */
    fun stop() {
        if (!isRunning.getAndSet(false)) return

        samplingFuture?.cancel(false)
        samplingFuture = null

        synchronized(this) {
            cpuSamples.clear()
            currentState.set(CpuState.NORMAL.ordinal)
            stateStartTimeMs = 0L
        }

        scheduler.shutdown()

        Log.i(TAG, "CPU monitor stopped (total high CPU events: $totalHighCpuEvents, " +
                "total elevated time: ${totalElevatedTimeMs}ms)")
    }

    /**
     * Reset the CPU monitor state.
     */
    fun reset() {
        synchronized(this) {
            cpuSamples.clear()
            currentState.set(CpuState.NORMAL.ordinal)
            stateStartTimeMs = 0L
            totalHighCpuEvents.set(0)
            totalElevatedTimeMs.set(0)
        }

        Log.d(TAG, "CPU monitor reset")
    }

    // ── CPU Sampling ───────────────────────────────────────────────────────────

    /**
     * Sample the current CPU usage.
     *
     * Reads /proc/self/stat for process CPU time and /proc/stat for system CPU time,
     * then calculates the CPU usage percentage over the sampling interval.
     */
    private fun sampleCpuUsage() {
        try {
            val (processTime, systemTime) = readCpuTimes()
            val now = System.currentTimeMillis()

            if (prevProcessCpuTime == 0L || prevSystemCpuTime == 0L) {
                // First sample — just store baseline
                prevProcessCpuTime = processTime
                prevSystemCpuTime = systemTime
                lastSampleTimeMs = now
                return
            }

            val processDelta = processTime - prevProcessCpuTime
            val systemDelta = systemTime - prevSystemCpuTime
            val timeDelta = now - lastSampleTimeMs

            prevProcessCpuTime = processTime
            prevSystemCpuTime = systemTime
            lastSampleTimeMs = now

            // Calculate CPU usage percentage
            // CPU% = (processDelta / systemDelta) * 100 * numCores
            // But since we're comparing process time to total system time,
            // we use: CPU% = (processDelta / timeDelta_ms) * 100
            // This gives us the fraction of a single core used by our process.
            val cpuUsage = if (timeDelta > 0) {
                (processDelta.toFloat() / timeDelta.toFloat()) * 100f
            } else {
                0f
            }

            // Clamp to reasonable range
            val clampedCpuUsage = cpuUsage.coerceIn(0f, 100f)

            // Add to sliding window
            synchronized(this) {
                cpuSamples.add(clampedCpuUsage)
                if (cpuSamples.size > windowSize) {
                    cpuSamples.removeAt(0)
                }

                // Calculate average over window
                val averageCpu = if (cpuSamples.isNotEmpty()) {
                    cpuSamples.sum() / cpuSamples.size.toFloat()
                } else {
                    0f
                }

                // Determine new state
                val newState = evaluateState(averageCpu)
                val oldState = CpuState.values()[currentState.get()]

                if (newState != oldState) {
                    currentState.set(newState.ordinal)

                    if (newState == CpuState.ELEVATED || newState == CpuState.HIGH) {
                        stateStartTimeMs = now
                    } else {
                        // NORMAL — reset elevated tracking
                        stateStartTimeMs = 0L
                    }

                    // Notify callback
                    stateCallback?.onCpuStateChanged(newState, averageCpu)

                    if (BuildConfig.DEBUG) {
                        Log.d(TAG, "CPU state changed: ${oldState.name} -> ${newState.name} " +
                                "(avg=${String.format("%.1f", averageCpu)}%, " +
                                "current=${String.format("%.1f", clampedCpuUsage)}%)")
                    }
                } else if (newState == CpuState.ELEVATED || newState == CpuState.HIGH) {
                    // Still elevated — check duration for high CPU event
                    val durationMs = now - stateStartTimeMs
                    if (durationMs >= HIGH_CPU_EVENT_INTERVAL_MS &&
                        durationMs % HIGH_CPU_EVENT_INTERVAL_MS < sampleIntervalMs * 2
                    ) {
                        totalHighCpuEvents.incrementAndGet()
                        totalElevatedTimeMs.addAndGet(sampleIntervalMs)
                        highCpuCallback?.onHighCpuEvent(averageCpu, durationMs)

                        if (BuildConfig.DEBUG) {
                            Log.w(TAG, "High CPU event: avg=${String.format("%.1f", averageCpu)}%, " +
                                    "duration=${durationMs}ms, total events=$totalHighCpuEvents")
                        }
                    }
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "Failed to sample CPU usage: ${e.message}")
        }
    }

    /**
     * Evaluate the CPU state based on the average usage.
     *
     * @param averageCpu The average CPU usage over the window.
     * @return The current CPU state.
     */
    private fun evaluateState(averageCpu: Float): CpuState {
        return when {
            averageCpu >= highThreshold -> CpuState.HIGH
            averageCpu >= elevatedThreshold -> CpuState.ELEVATED
            else -> CpuState.NORMAL
        }
    }

    /**
     * Read process and system CPU times from /proc filesystem.
     *
     * @return Pair of (processCpuTime, systemCpuTime) in milliseconds.
     */
    private fun readCpuTimes(): Pair<Long, Long> {
        val processTime = readProcessCpuTime()
        val systemTime = readSystemCpuTime()
        return Pair(processTime, systemTime)
    }

    /**
     * Read the current process's CPU time from /proc/self/stat.
     *
     * The format of /proc/self/stat is:
     * pid (comm) state ppid pgrp session tty_nr tpgid flags minflt cminflt majflt
     * cmajflt utime stime cutime cstime ...
     *
     * Fields 13 (utime) and 14 (stime) are the user and system CPU times
     * in clock ticks. We sum them and convert to milliseconds.
     *
     * @return Process CPU time in milliseconds.
     */
    private fun readProcessCpuTime(): Long {
        try {
            val reader = BufferedReader(FileReader("/proc/self/stat"))
            val line = reader.readLine() ?: return 0L
            reader.close()

            // Parse the stat file — fields are space-separated
            // The process name (comm) is in parentheses and may contain spaces
            val closeParenIndex = line.lastIndexOf(')')
            if (closeParenIndex < 0) return 0L

            val afterParen = line.substring(closeParenIndex + 2) // Skip ") "
            val fields = afterParen.split(" ")

            // Fields 11 and 12 (0-indexed) are utime and stime
            // But after removing the comm field, we need to adjust
            // Actually, fields 13 and 14 in the original format
            // After the closing paren, field 0 is state, field 1 is ppid, etc.
            // utime is field 11, stime is field 12 (0-indexed after state)
            if (fields.size < 13) return 0L

            val utime = fields.getOrNull(11)?.toLongOrNull() ?: 0L
            val stime = fields.getOrNull(12)?.toLongOrNull() ?: 0L

            // Convert clock ticks to milliseconds
            val clockTicks = getClockTicksPerSecond()
            return ((utime + stime) * 1000L) / clockTicks
        } catch (e: Exception) {
            return 0L
        }
    }

    /**
     * Read the total system CPU time from /proc/stat.
     *
     * The first line of /proc/stat contains the aggregate CPU times:
     * cpu user nice system idle iowait irq softirq steal guest guest_nice
     *
     * We sum all fields except idle, iowait, and guest to get the total
     * system CPU time.
     *
     * @return System CPU time in milliseconds.
     */
    private fun readSystemCpuTime(): Long {
        try {
            val reader = BufferedReader(FileReader("/proc/stat"))
            val firstLine = reader.readLine() ?: return 0L
            reader.close()

            if (!firstLine.startsWith("cpu ")) return 0L

            val fields = firstLine.split("\\s+".toRegex())
            if (fields.size < 5) return 0L

            // Sum all CPU times (fields 1-8 typically)
            var totalTime = 0L
            for (i in 1 until fields.size.coerceAtMost(9)) {
                totalTime += fields[i].toLongOrNull() ?: 0L
            }

            // Convert clock ticks to milliseconds
            val clockTicks = getClockTicksPerSecond()
            return (totalTime * 1000L) / clockTicks
        } catch (e: Exception) {
            return 0L
        }
    }

    /**
     * Get the number of clock ticks per second for this system.
     *
     * This is typically 100 (USER_HZ) on Android/Linux.
     */
    private fun getClockTicksPerSecond(): Long {
        return 100L // Standard USER_HZ on Android
    }

    // ── Status Methods ─────────────────────────────────────────────────────────

    /**
     * Get the current CPU state.
     */
    fun getCurrentState(): CpuState = CpuState.values()[currentState.get()]

    /**
     * Get the current average CPU usage over the sliding window.
     *
     * @return Average CPU usage percentage, or 0f if no samples.
     */
    fun getAverageCpuUsage(): Float {
        synchronized(this) {
            if (cpuSamples.isEmpty()) return 0f
            return cpuSamples.sum() / cpuSamples.size.toFloat()
        }
    }

    /**
     * Get the latest CPU usage sample.
     *
     * @return Latest CPU usage percentage, or 0f if no samples.
     */
    fun getLatestCpuUsage(): Float {
        synchronized(this) {
            return cpuSamples.lastOrNull() ?: 0f
        }
    }

    /**
     * Get the number of CPU samples in the window.
     */
    fun getSampleCount(): Int {
        synchronized(this) {
            return cpuSamples.size
        }
    }

    /**
     * Check if the CPU is currently in an elevated or high state.
     */
    fun isCpuConstrained(): Boolean {
        val state = CpuState.values()[currentState.get()]
        return state == CpuState.ELEVATED || state == CpuState.HIGH
    }

    /**
     * Check if the CPU is currently in a high state (>= 20%).
     */
    fun isCpuHigh(): Boolean {
        return CpuState.values()[currentState.get()] == CpuState.HIGH
    }

    /**
     * Get the total number of high CPU events logged.
     */
    fun getTotalHighCpuEvents(): Int = totalHighCpuEvents.get()

    /**
     * Get the total time spent in elevated/high state.
     */
    fun getTotalElevatedTimeMs(): Long = totalElevatedTimeMs.get()

    /**
     * Check if the monitor is currently running.
     */
    fun isRunning(): Boolean = isRunning.get()

    /**
     * Get the recommended scan interval multiplier based on CPU state.
     *
     * - NORMAL: 1.0x (no change)
     * - ELEVATED: 2.0x (reduce scan frequency)
     * - HIGH: 5.0x (pause non-critical scanning)
     *
     * @return Multiplier for the scan interval.
     */
    fun getRecommendedIntervalMultiplier(): Float {
        return when (CpuState.values()[currentState.get()]) {
            CpuState.NORMAL -> 1.0f
            CpuState.ELEVATED -> 2.0f
            CpuState.HIGH -> 5.0f
        }
    }

    /**
     * Check if non-critical scanning should be paused.
     *
     * @return true if CPU is in HIGH state.
     */
    fun shouldPauseNonCriticalScanning(): Boolean {
        return isCpuHigh()
    }

    companion object {
        /** Default sampling interval: 5 seconds. */
        const val DEFAULT_SAMPLE_INTERVAL_MS = 5000L

        /** Default sliding window size: 6 samples (30 seconds at 5s intervals). */
        const val DEFAULT_WINDOW_SIZE = 6

        /** Default elevated threshold: 10% CPU usage. */
        const val DEFAULT_ELEVATED_THRESHOLD = 10.0f

        /** Default high threshold: 20% CPU usage. */
        const val DEFAULT_HIGH_THRESHOLD = 20.0f

        /** Interval for logging high CPU events: 30 seconds. */
        private const val HIGH_CPU_EVENT_INTERVAL_MS = 30000L
    }
}
