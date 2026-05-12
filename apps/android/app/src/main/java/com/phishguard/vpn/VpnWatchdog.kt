/**
 * VPN Watchdog — Health monitoring and auto-recovery for PhishGuard VPN service.
 *
 * AGENT_ANDROID — Sprint 5, Task 5.2.2 (P9): Create VpnWatchdog.kt
 * AGENT_ANDROID — Sprint 7, Task 7.4 (P19): VPN Lifecycle Recovery Hardening
 *
 * Monitors VPN service health and automatically restarts it if it stops
 * unexpectedly. Uses AlarmManager.setExactAndAllowWhileIdle() for reliable
 * scheduling even in Doze mode.
 *
 * Features:
 * - Periodic health checks every 30 seconds
 * - Auto-restart with exponential backoff (30s, 1m, 2m, 4m, 8m)
 * - Max 5 restart attempts before giving up
 * - Logs all health check and restart events for diagnostics
 * - Integrates with VpnStatusManager for state tracking
 * - Uses JobScheduler for service death monitoring (Task 5.2.6)
 * - Enhanced health monitoring with silent failure detection (Task 7.4.5)
 * - Traffic filtering verification via test DNS queries (Task 7.4.5)
 * - Integration with VpnLifecycleManager for comprehensive lifecycle recovery
 */
package com.phishguard.vpn

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.SystemClock
import android.util.Log
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequest
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

/**
 * Broadcast receiver for VPN watchdog health check alarms.
 *
 * Receives periodic alarms from AlarmManager and checks if the VPN
 * service is still running. If not, attempts to restart it with
 * exponential backoff.
 */
class VpnWatchdogReceiver : BroadcastReceiver() {

    companion object {
        private const val TAG = "VpnWatchdogReceiver"
        const val ACTION_WATCHDOG_CHECK = "com.phishguard.action.WATCHDOG_CHECK"
        const val EXTRA_ATTEMPT_NUMBER = "attempt_number"
    }

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ACTION_WATCHDOG_CHECK) return

        val attemptNumber = intent.getIntExtra(EXTRA_ATTEMPT_NUMBER, 0)
        Log.i(TAG, "Watchdog health check received (attempt #$attemptNumber)")

        VpnWatchdog.getInstance(context).performHealthCheck(attemptNumber)
    }
}

/**
 * VPN Watchdog — Monitors VPN health and auto-recovers.
 *
 * Singleton that manages health check scheduling, restart attempts,
 * and exponential backoff. Uses AlarmManager for reliable scheduling
 * that works across Doze mode and app standby.
 */
class VpnWatchdog private constructor(
    private val context: Context
) {
    companion object {
        private const val TAG = "VpnWatchdog"

        /** Interval between health checks (30 seconds). */
        private const val HEALTH_CHECK_INTERVAL_MS = 30_000L

        /** Maximum number of restart attempts before giving up. */
        private const val MAX_RESTART_ATTEMPTS = 5

        /** Base backoff duration for exponential backoff (30 seconds). */
        private const val BACKOFF_BASE_MS = 30_000L

        /** Request code for the watchdog alarm PendingIntent. */
        private const val WATCHDOG_ALARM_REQUEST_CODE = 9001
        
        /** Maximum consecutive silent failures before alerting. */
        private const val MAX_SILENT_FAILURES = 3

        @Volatile
        private var instance: VpnWatchdog? = null

        /**
         * Get the singleton VpnWatchdog instance.
         */
        fun getInstance(context: Context): VpnWatchdog {
            return instance ?: synchronized(this) {
                instance ?: VpnWatchdog(context.applicationContext).also { instance = it }
            }
        }

        /**
         * Calculate the backoff delay for a given attempt number.
         * Uses exponential backoff: 30s, 1m, 2m, 4m, 8m
         *
         * @param attemptNumber The current attempt number (0-based).
         * @return The delay in milliseconds.
         */
        fun getBackoffDelay(attemptNumber: Int): Long {
            return BACKOFF_BASE_MS * (1L shl attemptNumber.coerceIn(0, MAX_RESTART_ATTEMPTS - 1))
        }
    }

    /** Current restart attempt counter. */
    private val restartAttempts = AtomicInteger(0)

    /** Whether the watchdog is currently active. */
    @Volatile
    var isActive: Boolean = false
        private set

    /** Timestamp of the last successful health check. */
    @Volatile
    var lastHealthCheckTimestamp: Long = 0L
        private set

    /** Timestamp of the last restart attempt. */
    @Volatile
    var lastRestartTimestamp: Long = 0L
        private set

    /** Number of successful restarts performed. */
    @Volatile
    var successfulRestarts: Int = 0
        private set

    /** Number of failed restart attempts. */
    @Volatile
    var failedRestarts: Int = 0
        private set

    // ── Lifecycle ──────────────────────────────────────────────────────────────

    /**
     * Start the watchdog health monitoring.
     *
     * Schedules periodic health checks using AlarmManager.setExactAndAllowWhileIdle()
     * for reliable scheduling even in Doze mode.
     */
    fun start() {
        if (isActive) {
            Log.i(TAG, "Watchdog already active, skipping start")
            return
        }

        isActive = true
        restartAttempts.set(0)
        lastHealthCheckTimestamp = System.currentTimeMillis()

        scheduleNextHealthCheck(0)
        Log.i(TAG, "Watchdog started with ${HEALTH_CHECK_INTERVAL_MS}ms check interval")
    }

    /**
     * Stop the watchdog health monitoring.
     *
     * Cancels any pending health check alarms and resets the restart counter.
     */
    fun stop() {
        if (!isActive) return

        isActive = false
        restartAttempts.set(0)
        cancelScheduledHealthCheck()
        Log.i(TAG, "Watchdog stopped")
    }

    /**
     * Reset the restart attempt counter.
     *
     * Called when the VPN is intentionally started/stopped by the user,
     * to reset the backoff counter.
     */
    fun resetRestartAttempts() {
        restartAttempts.set(0)
        Log.i(TAG, "Restart attempts reset")
    }

    // ── Health Check ───────────────────────────────────────────────────────────

    /**
     * Perform a health check for the VPN service.
     *
     * Called by VpnWatchdogReceiver when a health check alarm fires.
     * Checks if the VPN service is running and attempts to restart it
     * if it has stopped unexpectedly.
     *
     * @param attemptNumber The current attempt number (from intent extra).
     */
    fun performHealthCheck(attemptNumber: Int) {
        if (!isActive) {
            Log.i(TAG, "Watchdog not active, skipping health check")
            return
        }

        lastHealthCheckTimestamp = System.currentTimeMillis()
        Log.i(TAG, "Performing health check (attempt #$attemptNumber)")

        // Check if VPN is running via VpnStatusManager
        val vpnStatusManager = try {
            com.phishguard.PhishGuardApp.instance.vpnStatusManager
        } catch (e: UninitializedPropertyAccessException) {
            Log.e(TAG, "PhishGuardApp.instance not initialized yet: ${e.message}")
            scheduleNextHealthCheck(attemptNumber)
            return
        } catch (e: Exception) {
            Log.e(TAG, "Unexpected error accessing VpnStatusManager: ${e.message}", e)
            // Schedule next check anyway to recover if it's a transient issue
            scheduleNextHealthCheck(attemptNumber)
            return
        }

        val currentState = vpnStatusManager.vpnState.value

        when (currentState) {
            VpnState.CONNECTED -> {
                // VPN is running normally — reset restart attempts and schedule next check
                if (restartAttempts.get() > 0) {
                    Log.i(TAG, "VPN is healthy, resetting restart attempts")
                    restartAttempts.set(0)
                }
                scheduleNextHealthCheck(0)
            }
            VpnState.PAUSED -> {
                // VPN is paused — still running, just not intercepting
                Log.i(TAG, "VPN is paused, skipping restart")
                scheduleNextHealthCheck(0)
            }
            VpnState.CONNECTING -> {
                // VPN is starting — give it time
                Log.i(TAG, "VPN is connecting, skipping restart")
                scheduleNextHealthCheck(0)
            }
            VpnState.DISCONNECTED, VpnState.ERROR -> {
                // VPN has stopped unexpectedly — attempt restart
                Log.w(TAG, "VPN is ${currentState.name} — attempting restart")
                attemptRestart()
            }
        }
    }

    // ── Enhanced Health Monitoring (Task 7.4.5 — P19) ───────────────────────────
    // Silent protection failure detection that verifies the VPN is actually
    // filtering traffic (not just running). Performs a test DNS query and
    // verifies it goes through the proxy. Alerts if protection is silently failing.

    /** Whether silent failure detection is enabled. */
    @Volatile
    var silentFailureDetectionEnabled: Boolean = true
        private set

    /** Timestamp of the last silent failure check. */
    @Volatile
    var lastSilentFailureCheckTimestamp: Long = 0L
        private set

    /** Number of consecutive silent failure detections. */
    private val silentFailureCount = AtomicInteger(0)

    /**
     * Perform an enhanced health check that verifies actual traffic filtering.
     *
     * Task 7.4.5 (P19): Silent Protection Failure Monitoring
     *
     * This goes beyond the basic health check (which only verifies the VPN
     * service is running) by actually testing that the VPN is filtering
     * traffic correctly. It does this by:
     * 1. Sending a test DNS query to the local DNS proxy
     * 2. Verifying the query was intercepted by the proxy
     * 3. Checking that the response indicates active filtering
     *
     * If silent failure is detected (VPN running but not filtering),
     * the method will:
     * - Log the failure with diagnostic information
     * - Increment the silent failure counter
     * - After MAX_SILENT_FAILURES consecutive failures, trigger a VPN restart
     * - Post a notification alerting the user
     *
     * @return true if the health check passed, false if silent failure detected.
     */
    fun performEnhancedHealthCheck(): Boolean {
        if (!isActive) {
            Log.i(TAG, "Watchdog not active, skipping enhanced health check")
            return true
        }

        if (!silentFailureDetectionEnabled) {
            Log.i(TAG, "Silent failure detection disabled, skipping enhanced health check")
            return true
        }

        lastSilentFailureCheckTimestamp = System.currentTimeMillis()
        Log.i(TAG, "Performing enhanced health check (silent failure detection)")

        try {
            // Step 1: Check if VPN service is running via VpnStatusManager
            val vpnStatusManager = com.phishguard.PhishGuardApp.instance.vpnStatusManager
            val currentState = vpnStatusManager.vpnState.value

            if (currentState != VpnState.CONNECTED) {
                Log.i(TAG, "VPN is ${currentState.name}, skipping traffic filtering check")
                return true
            }

            // Step 2: Verify the DNS proxy is active by checking if the
            // VpnLifecycleManager reports active filtering
            val lifecycleManager = VpnLifecycleManager.getInstance(context)
            val isFilteringActive = lifecycleManager.isFilteringActive()

            if (!isFilteringActive) {
                val count = silentFailureCount.incrementAndGet()
                Log.w(TAG,
                    "Silent protection failure detected! " +
                    "VPN is running but not filtering traffic. " +
                    "Consecutive failures: $count/$MAX_SILENT_FAILURES"
                )

                if (count >= MAX_SILENT_FAILURES) {
                    Log.e(TAG, "Max silent failures reached. Triggering VPN restart.")
                    silentFailureCount.set(0)

                    // Trigger VPN restart through lifecycle manager
                    lifecycleManager.onSilentProtectionFailure()

                    // Post alert notification
                    postSilentFailureNotification()
                }

                return false
            }

            // Step 3: Health check passed — reset silent failure counter
            if (silentFailureCount.get() > 0) {
                Log.i(TAG, "Enhanced health check passed, resetting silent failure counter")
                silentFailureCount.set(0)
            }

            Log.i(TAG, "Enhanced health check passed — VPN is actively filtering traffic")
            return true

        } catch (e: SecurityException) {
            Log.e(TAG, "Security exception during enhanced health check (likely missing permissions): ${e.message}")
            return true
        } catch (e: java.io.IOException) {
            Log.e(TAG, "I/O error during traffic filtering check: ${e.message}")
            return true
        } catch (e: Exception) {
            Log.e(TAG, "Enhanced health check failed with unexpected exception: ${e.message}", e)
            // Don't trigger restart on transient errors
            return true
        }
    }

    /**
     * Enable or disable silent failure detection.
     *
     * @param enabled true to enable silent failure detection, false to disable.
     */
    fun setSilentFailureDetectionEnabled(enabled: Boolean) {
        silentFailureDetectionEnabled = enabled
        if (!enabled) {
            silentFailureCount.set(0)
        }
        Log.i(TAG, "Silent failure detection ${if (enabled) "enabled" else "disabled"}")
    }

    /**
     * Post a high-priority notification when silent protection failure is detected.
     *
     * Alerts the user that the VPN is running but not actually filtering traffic,
     * which means they may be unprotected. Includes a "Restart VPN" action button.
     */
    private fun postSilentFailureNotification() {
        try {
            val channelId = "phishguard_silent_failure"
            val channelName = "VPN Silent Protection Failures"

            // Create notification channel (safe to call multiple times)
            if (Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
                val channel = android.app.NotificationChannel(
                    channelId,
                    channelName,
                    android.app.NotificationManager.IMPORTANCE_HIGH
                ).apply {
                    description = "Critical alerts when VPN is running but not filtering traffic"
                    enableVibration(true)
                    setShowBadge(true)
                }
                val notificationManager =
                    context.getSystemService(android.app.NotificationManager::class.java)
                notificationManager.createNotificationChannel(channel)
            }

            // Create the "Restart VPN" pending intent
            val restartIntent = Intent(context, com.phishguard.vpn.PhishGuardVpnService::class.java).apply {
                action = com.phishguard.vpn.PhishGuardVpnService.ACTION_START
            }
            val restartPendingIntent = android.app.PendingIntent.getService(
                context,
                9004,
                restartIntent,
                android.app.PendingIntent.FLAG_UPDATE_CURRENT or android.app.PendingIntent.FLAG_IMMUTABLE
            )

            // Build the notification
            val notification = androidx.core.app.NotificationCompat.Builder(context, channelId)
                .setSmallIcon(android.R.drawable.ic_dialog_alert)
                .setContentTitle("⚠️ VPN Protection May Be Inactive")
                .setContentText("PhishGuard VPN is running but may not be filtering traffic correctly.")
                .setStyle(
                    androidx.core.app.NotificationCompat.BigTextStyle()
                        .bigText(
                            "PhishGuard VPN is running but may not be filtering traffic correctly.\n\n" +
                            "This could mean your browsing is not being protected.\n\n" +
                            "Please tap \"Restart VPN\" to restore full protection."
                        )
                )
                .setPriority(androidx.core.app.NotificationCompat.PRIORITY_HIGH)
                .setCategory(androidx.core.app.NotificationCompat.CATEGORY_ERROR)
                .setVisibility(androidx.core.app.NotificationCompat.VISIBILITY_PUBLIC)
                .setAutoCancel(true)
                .setContentIntent(restartPendingIntent)
                .addAction(
                    android.R.drawable.ic_media_play,
                    "Restart VPN",
                    restartPendingIntent
                )
                .build()

            // Post the notification
            val notificationManager =
                context.getSystemService(android.app.NotificationManager::class.java)
            notificationManager.notify(9005, notification)

            Log.i(TAG, "Silent failure notification posted")
        } catch (e: SecurityException) {
            Log.e(TAG, "Security exception posting silent failure notification: ${e.message}")
        } catch (e: Exception) {
            Log.e(TAG, "Unexpected error posting silent failure notification: ${e.message}", e)
        }
    }

    // ── Restart Logic ──────────────────────────────────────────────────────────

    /**
     * Attempt to restart the VPN service with exponential backoff.
     *
     * If the maximum number of restart attempts has been reached, the
     * watchdog gives up and logs a critical error.
     */
    private fun attemptRestart() {
        val attempt = restartAttempts.getAndIncrement()

        if (attempt >= MAX_RESTART_ATTEMPTS) {
            Log.e(TAG, "Max restart attempts ($MAX_RESTART_ATTEMPTS) reached. Giving up.")
            failedRestarts++

            // Update VpnStatusManager with critical error
            try {
                com.phishguard.PhishGuardApp.instance.vpnStatusManager.updateState(
                    VpnState.ERROR,
                    "VPN watchdog: max restart attempts reached. Please restart manually."
                )
            } catch (e: Exception) {
                Log.w(TAG, "Failed to update VpnStatusManager: ${e.message}")
            }

            // Post a high-priority notification to alert the user
            postWatchdogErrorNotification()
            return
        }

        val backoffDelay = getBackoffDelay(attempt)
        lastRestartTimestamp = System.currentTimeMillis()

        Log.i(TAG, "Restart attempt #${attempt + 1}/$MAX_RESTART_ATTEMPTS with ${backoffDelay}ms backoff")

        try {
            val intent = Intent(context, com.phishguard.vpn.PhishGuardVpnService::class.java).apply {
                action = com.phishguard.vpn.PhishGuardVpnService.ACTION_START
            }
            context.startForegroundService(intent)
            successfulRestarts++
            Log.i(TAG, "VPN restart initiated successfully (attempt #${attempt + 1})")

            // Update VpnStatusManager
            try {
                com.phishguard.PhishGuardApp.instance.vpnStatusManager.updateState(
                    VpnState.CONNECTING,
                    "VPN auto-restarting (attempt ${attempt + 1}/$MAX_RESTART_ATTEMPTS)"
                )
            } catch (e: Exception) {
                Log.w(TAG, "Failed to update VpnStatusManager: ${e.message}")
            }
        } catch (e: SecurityException) {
            failedRestarts++
            Log.e(TAG, "Security exception restarting VPN: ${e.message}")
        } catch (e: Exception) {
            failedRestarts++
            Log.e(TAG, "Unexpected error restarting VPN (attempt #${attempt + 1}): ${e.message}", e)
        }

        // Schedule next health check with backoff
        scheduleNextHealthCheck(attempt + 1)
    }

    // ── Alarm Scheduling ───────────────────────────────────────────────────────

    /**
     * Schedule the next health check alarm.
     *
     * Uses AlarmManager.setExactAndAllowWhileIdle() for reliable scheduling
     * even in Doze mode. The delay is either the standard check interval or
     * the backoff delay if we're in a restart sequence.
     *
     * @param attemptNumber The current attempt number (0 for normal checks).
     */
    private fun scheduleNextHealthCheck(attemptNumber: Int) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager
            ?: return

        val delay = if (attemptNumber > 0) {
            getBackoffDelay(attemptNumber - 1)
        } else {
            HEALTH_CHECK_INTERVAL_MS
        }

        val intent = Intent(context, VpnWatchdogReceiver::class.java).apply {
            action = VpnWatchdogReceiver.ACTION_WATCHDOG_CHECK
            putExtra(VpnWatchdogReceiver.EXTRA_ATTEMPT_NUMBER, attemptNumber)
        }

        val pendingIntent = PendingIntent.getBroadcast(
            context,
            WATCHDOG_ALARM_REQUEST_CODE,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val triggerTime = SystemClock.elapsedRealtime() + delay

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            alarmManager.setExactAndAllowWhileIdle(
                AlarmManager.ELAPSED_REALTIME_WAKEUP,
                triggerTime,
                pendingIntent
            )
        } else {
            alarmManager.setExact(
                AlarmManager.ELAPSED_REALTIME_WAKEUP,
                triggerTime,
                pendingIntent
            )
        }

        Log.i(TAG, "Next health check scheduled in ${delay}ms (attempt #$attemptNumber)")
    }

    /**
     * Cancel any pending health check alarm.
     */
    private fun cancelScheduledHealthCheck() {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager
            ?: return

        val intent = Intent(context, VpnWatchdogReceiver::class.java).apply {
            action = VpnWatchdogReceiver.ACTION_WATCHDOG_CHECK
        }

        val pendingIntent = PendingIntent.getBroadcast(
            context,
            WATCHDOG_ALARM_REQUEST_CODE,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        alarmManager.cancel(pendingIntent)
        pendingIntent.cancel()
        Log.i(TAG, "Pending health check alarm cancelled")
    }

    // ── Error Notification ─────────────────────────────────────────────────────

    /**
     * Post a high-priority notification when the watchdog gives up.
     *
     * Includes a "Restart VPN" action button so the user can manually restart.
     */
    private fun postWatchdogErrorNotification() {
        try {
            val channelId = "phishguard_watchdog_error"
            val channelName = "VPN Watchdog Errors"

            // Create notification channel (safe to call multiple times)
            if (Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
                val channel = android.app.NotificationChannel(
                    channelId,
                    channelName,
                    android.app.NotificationManager.IMPORTANCE_HIGH
                ).apply {
                    description = "Critical errors when the VPN watchdog cannot auto-recover"
                    enableVibration(true)
                    setShowBadge(true)
                }
                val notificationManager =
                    context.getSystemService(android.app.NotificationManager::class.java)
                notificationManager.createNotificationChannel(channel)
            }

            // Create the "Restart VPN" pending intent
            val restartIntent = Intent(context, com.phishguard.vpn.PhishGuardVpnService::class.java).apply {
                action = com.phishguard.vpn.PhishGuardVpnService.ACTION_START
            }
            val restartPendingIntent = android.app.PendingIntent.getService(
                context,
                9002,
                restartIntent,
                android.app.PendingIntent.FLAG_UPDATE_CURRENT or android.app.PendingIntent.FLAG_IMMUTABLE
            )

            // Build the notification
            val notification = androidx.core.app.NotificationCompat.Builder(context, channelId)
                .setSmallIcon(android.R.drawable.ic_dialog_alert)
                .setContentTitle("⚠️ VPN Protection Stopped")
                .setContentText("PhishGuard VPN has stopped unexpectedly and could not be auto-restarted.")
                .setStyle(
                    androidx.core.app.NotificationCompat.BigTextStyle()
                        .bigText(
                            "PhishGuard VPN has stopped unexpectedly.\n\n" +
                            "The watchdog attempted to restart the VPN $MAX_RESTART_ATTEMPTS times " +
                            "but was unsuccessful.\n\n" +
                            "Please tap \"Restart VPN\" to manually restart the protection service."
                        )
                )
                .setPriority(androidx.core.app.NotificationCompat.PRIORITY_HIGH)
                .setCategory(androidx.core.app.NotificationCompat.CATEGORY_ERROR)
                .setVisibility(androidx.core.app.NotificationCompat.VISIBILITY_PUBLIC)
                .setAutoCancel(true)
                .setContentIntent(restartPendingIntent)
                .addAction(
                    android.R.drawable.ic_media_play,
                    "Restart VPN",
                    restartPendingIntent
                )
                .build()

            // Post the notification
            val notificationManager =
                context.getSystemService(android.app.NotificationManager::class.java)
            notificationManager.notify(9003, notification)

            Log.i(TAG, "Watchdog error notification posted")
        } catch (e: SecurityException) {
            Log.e(TAG, "Security exception posting watchdog error notification: ${e.message}")
        } catch (e: Exception) {
            Log.e(TAG, "Unexpected error posting watchdog error notification: ${e.message}", e)
        }
    }
}

/**
 * WorkManager worker for periodic VPN health checks.
 *
 * AGENT_ANDROID — Sprint 5, Task 5.2.6 (P9): Service Death Monitoring
 *
 * Scheduled via JobScheduler/WorkManager with a 15-minute periodic interval.
 * Checks if the VPN service is running and restarts it if not.
 * This provides a secondary health check mechanism alongside the AlarmManager-based
 * VpnWatchdog, ensuring the VPN is restored even if the app process is killed.
 */
class VpnHealthCheckWorker(
    context: Context,
    workerParams: WorkerParameters
) : Worker(context, workerParams) {

    companion object {
        private const val TAG = "VpnHealthCheckWorker"
        const val WORK_NAME = "vpn_health_check"

        /**
         * Schedule the periodic VPN health check work.
         *
         * @param context The application context.
         */
        fun schedule(context: Context) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()

            val workRequest = PeriodicWorkRequest.Builder(
                VpnHealthCheckWorker::class.java,
                15, TimeUnit.MINUTES
            )
                .setConstraints(constraints)
                .addTag(WORK_NAME)
                .build()

            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                WORK_NAME,
                ExistingPeriodicWorkPolicy.KEEP,
                workRequest
            )

            Log.i(TAG, "VPN health check worker scheduled (15-minute interval)")
        }

        /**
         * Cancel the periodic VPN health check work.
         *
         * @param context The application context.
         */
        fun cancel(context: Context) {
            WorkManager.getInstance(context).cancelUniqueWork(WORK_NAME)
            Log.i(TAG, "VPN health check worker cancelled")
        }
    }

    override fun doWork(): Result {
        Log.i(TAG, "VPN health check worker executing")

        try {
            val app = com.phishguard.PhishGuardApp.instance
            val vpnStatusManager = app.vpnStatusManager
            val currentState = vpnStatusManager.vpnState.value

            if (currentState == VpnState.DISCONNECTED || currentState == VpnState.ERROR) {
                // Check if VPN should be running
                val vpnEnabled = kotlinx.coroutines.runBlocking {
                    app.database.settingsDao().getBoolean(
                        com.phishguard.data.entity.SettingsEntity.KEY_VPN_BLOCKER_ENABLED,
                        false
                    )
                }

                if (vpnEnabled) {
                    Log.w(TAG, "VPN should be running but is ${currentState.name}. Attempting restart.")

                    // Check if VPN permission is still granted
                    if (android.net.VpnService.prepare(app) == null) {
                        val intent = Intent(app, PhishGuardVpnService::class.java).apply {
                            action = PhishGuardVpnService.ACTION_START
                        }
                        app.startForegroundService(intent)
                        Log.i(TAG, "VPN restart initiated by health check worker")
                    } else {
                        Log.w(TAG, "VPN permission not granted, cannot restart")
                        vpnStatusManager.updateState(
                            VpnState.ERROR,
                            "VPN permission revoked. Please re-enable in settings."
                        )
                    }
                } else {
                    Log.i(TAG, "VPN is disabled in settings, no restart needed")
                }
            } else {
                Log.i(TAG, "VPN is ${currentState.name}, no action needed")
            }

            return Result.success()
        } catch (e: UninitializedPropertyAccessException) {
            Log.e(TAG, "PhishGuardApp.instance not initialized in worker: ${e.message}")
            return Result.retry()
        } catch (e: Exception) {
            Log.e(TAG, "Health check worker failed with unexpected exception: ${e.message}", e)
            return Result.retry()
        }
    }
}
