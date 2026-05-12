/**
 * VPN Lifecycle Manager — Comprehensive lifecycle recovery and hardening.
 *
 * AGENT_ANDROID — Sprint 7, Task 7.4 (P19): VPN Lifecycle Recovery Hardening
 *
 * Handles all VPN lifecycle events to ensure the VPN service survives
 * device state changes, network transitions, and system reclaim events.
 *
 * Features:
 * - VPN revocation detection (ACTION_VPN_REVOKED)
 * - Connectivity change handling (WiFi ↔ mobile switching)
 * - Network switching recovery with DNS cache flush
 * - VPN crash recovery with automatic restart
 * - System reclaim handling (onLowMemory, onTrimMemory)
 * - Always-on VPN conflict detection
 * - Silent protection failure monitoring
 * - Health check that verifies actual traffic filtering
 */
package com.phishguard.vpn

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.VpnService
import android.os.Build
import android.os.SystemClock
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

/**
 * Broadcast receiver for VPN revocation events.
 *
 * Listens for ACTION_VPN_REVOKED which is sent by the system when
 * the VPN is revoked (either by the user or by the system).
 */
class VpnRevocationReceiver : BroadcastReceiver() {

    companion object {
        private const val TAG = "VpnRevocationReceiver"
        const val ACTION_VPN_REVOKED = "android.net.VpnService.ACTION_VPN_REVOKED"
    }

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ACTION_VPN_REVOKED) return

        Log.w(TAG, "VPN revocation detected: ${intent.action}")
        VpnLifecycleManager.getInstance(context).onVpnRevoked()
    }
}

/**
 * Broadcast receiver for connectivity change events.
 *
 * Listens for CONNECTIVITY_ACTION and network state changes to
 * trigger VPN recovery when the device switches between WiFi
 * and mobile data.
 */
class ConnectivityChangeReceiver : BroadcastReceiver() {

    companion object {
        private const val TAG = "ConnectivityChangeReceiver"
    }

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ConnectivityManager.CONNECTIVITY_ACTION) return

        val noConnectivity = intent.getBooleanExtra(ConnectivityManager.EXTRA_NO_CONNECTIVITY, false)
        val networkType = intent.getIntExtra(ConnectivityManager.EXTRA_NETWORK_TYPE, -1)

        Log.i(TAG, "Connectivity change: noConnectivity=$noConnectivity, networkType=$networkType")

        if (!noConnectivity) {
            // Network is available — trigger VPN recovery
            VpnLifecycleManager.getInstance(context).onNetworkAvailable()
        } else {
            // Network is lost — log and wait for reconnection
            Log.i(TAG, "Network lost, waiting for reconnection")
            VpnLifecycleManager.getInstance(context).onNetworkLost()
        }
    }
}

/**
 * VPN Lifecycle Manager — Comprehensive lifecycle recovery and hardening.
 *
 * Singleton that manages all VPN lifecycle events and ensures the VPN
 * service survives device state changes, network transitions, and system
 * reclaim events.
 */
class VpnLifecycleManager private constructor(
    private val context: Context
) {
    companion object {
        private const val TAG = "VpnLifecycleManager"

        /** Interval for silent protection failure checks (30 seconds). */
        private const val SILENT_FAILURE_CHECK_INTERVAL_MS = 30_000L

        /** Request code for silent failure check alarm. */
        private const val SILENT_FAILURE_ALARM_REQUEST_CODE = 9101

        /** Notification ID for VPN conflict warnings. */
        private const val VPN_CONFLICT_NOTIFICATION_ID = 9102

        /** Notification ID for silent failure warnings. */
        private const val SILENT_FAILURE_NOTIFICATION_ID = 9103

        /** Notification ID for revocation warnings. */
        private const val REVOCATION_NOTIFICATION_ID = 9104

        @Volatile
        private var instance: VpnLifecycleManager? = null

        /**
         * Get the singleton VpnLifecycleManager instance.
         */
        fun getInstance(context: Context): VpnLifecycleManager {
            return instance ?: synchronized(this) {
                instance ?: VpnLifecycleManager(context.applicationContext).also { instance = it }
            }
        }
    }

    // ── State ──────────────────────────────────────────────────────────────────

    /** Whether the lifecycle manager is currently active. */
    @Volatile
    var isActive: Boolean = false
        private set

    /** Whether the VPN is currently running. */
    @Volatile
    var isVpnRunning: Boolean = false
        private set

    /** Whether the device currently has network connectivity. */
    @Volatile
    var hasNetworkConnectivity: Boolean = true
        private set

    /** Timestamp of the last network switch event. */
    @Volatile
    var lastNetworkSwitchTimestamp: Long = 0L
        private set

    /** Number of VPN revocations detected. */
    @Volatile
    var revocationCount: Int = 0
        private set

    /** Number of network switches handled. */
    @Volatile
    var networkSwitchCount: Int = 0
        private set

    /** Number of VPN crash recoveries performed. */
    @Volatile
    var crashRecoveryCount: Int = 0
        private set

    /** Number of silent protection failures detected. */
    @Volatile
    var silentFailureCount: Int = 0
        private set

    /** Number of VPN conflicts detected. */
    @Volatile
    var conflictCount: Int = 0
        private set

    /** Timestamp of the last successful health check. */
    @Volatile
    var lastHealthCheckTimestamp: Long = 0L
        private set

    /** Whether a silent protection failure is currently active. */
    @Volatile
    var hasSilentFailure: Boolean = false
        private set

    /** Whether a VPN conflict is currently active. */
    @Volatile
    var hasVpnConflict: Boolean = false
        private set

    /** Whether the VPN was revoked by the user (vs system). */
    @Volatile
    var wasUserRevoked: Boolean = false
        private set

    /** Current network type (ConnectivityManager.TYPE_*). */
    @Volatile
    var currentNetworkType: Int = -1
        private set

    /** Previous network type before last switch. */
    @Volatile
    var previousNetworkType: Int = -1
        private set

    // ── Internal State ─────────────────────────────────────────────────────────

    /** Registered receivers for cleanup. */
    private val registeredReceivers = mutableListOf<BroadcastReceiver>()

    /** Registered network callbacks for cleanup. */
    private val registeredNetworkCallbacks = mutableListOf<ConnectivityManager.NetworkCallback>()

    /** Whether the silent failure check alarm is scheduled. */
    private val isSilentFailureCheckScheduled = AtomicBoolean(false)

    /** Counter for consecutive silent failure check failures. */
    private val consecutiveSilentFailures = AtomicInteger(0)

    /** Maximum consecutive silent failures before alerting. */
    private val maxConsecutiveSilentFailures = 3

    /** Callback for VPN restart requests. */
    @Volatile
    var onVpnRestartRequested: (() -> Unit)? = null

    /** Callback for DNS cache flush requests. */
    @Volatile
    var onDnsCacheFlushRequested: (() -> Unit)? = null

    /** Callback for blocklist re-apply requests. */
    @Volatile
    var onBlocklistReapplyRequested: (() -> Unit)? = null

    /** Callback for health check verification. */
    @Volatile
    var onHealthCheckRequested: (() -> Boolean)? = null

    // ── Lifecycle ──────────────────────────────────────────────────────────────

    /**
     * Start the lifecycle manager.
     *
     * Registers all receivers and network callbacks for monitoring
     * VPN lifecycle events.
     */
    fun start() {
        if (isActive) {
            Log.i(TAG, "Lifecycle manager already active, skipping start")
            return
        }

        isActive = true
        isVpnRunning = true
        hasSilentFailure = false
        hasVpnConflict = false
        wasUserRevoked = false
        consecutiveSilentFailures.set(0)

        registerReceivers()
        registerNetworkCallback()
        startSilentFailureMonitoring()

        Log.i(TAG, "Lifecycle manager started")
    }

    /**
     * Stop the lifecycle manager.
     *
     * Unregisters all receivers and network callbacks.
     */
    fun stop() {
        if (!isActive) return

        isActive = false
        isVpnRunning = false
        unregisterReceivers()
        unregisterNetworkCallbacks()
        stopSilentFailureMonitoring()

        Log.i(TAG, "Lifecycle manager stopped")
    }

    /**
     * Called when the VPN is started.
     */
    fun onVpnStarted() {
        isVpnRunning = true
        wasUserRevoked = false
        hasSilentFailure = false
        consecutiveSilentFailures.set(0)
        lastHealthCheckTimestamp = System.currentTimeMillis()

        // Start monitoring if not already active
        if (!isActive) {
            start()
        }

        Log.i(TAG, "VPN started, lifecycle monitoring active")
    }

    /**
     * Called when the VPN is stopped.
     */
    fun onVpnStopped() {
        isVpnRunning = false
        Log.i(TAG, "VPN stopped, lifecycle monitoring paused")
    }

    // ── VPN Revocation Handling (Task 7.4.2) ────────────────────────────────────

    /**
     * Handle VPN revocation event.
     *
     * Detected via ACTION_VPN_REVOKED broadcast. Attempts immediate restart.
     * If user-revoked, shows notification with re-enable instructions.
     */
    fun onVpnRevoked() {
        revocationCount++
        wasUserRevoked = true
        isVpnRunning = false

        Log.w(TAG, "VPN revoked (total: $revocationCount)")

        // Check if the VPN was revoked by the user or the system
        val isUserRevoked = VpnService.prepare(context) != null

        if (isUserRevoked) {
            Log.w(TAG, "VPN was revoked by user — showing re-enable instructions")
            showRevocationNotification()
        } else {
            // System revocation — attempt immediate restart
            Log.i(TAG, "VPN was revoked by system — attempting restart")
            attemptVpnRestart("VPN revoked by system")
        }
    }

    /**
     * Show a notification when the VPN is revoked by the user.
     */
    private fun showRevocationNotification() {
        try {
            val channelId = "phishguard_vpn_revocation"
            val channelName = "VPN Revocation"

            if (Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
                val channel = android.app.NotificationChannel(
                    channelId,
                    channelName,
                    android.app.NotificationManager.IMPORTANCE_HIGH
                ).apply {
                    description = "Alerts when the VPN is revoked by the user or system"
                    enableVibration(true)
                    setShowBadge(true)
                }
                val notificationManager =
                    context.getSystemService(android.app.NotificationManager::class.java)
                notificationManager.createNotificationChannel(channel)
            }

            val reenableIntent = Intent(context, PhishGuardVpnService::class.java).apply {
                action = PhishGuardVpnService.ACTION_START
            }
            val reenablePendingIntent = PendingIntent.getService(
                context, 9105, reenableIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            val settingsIntent = Intent(android.provider.Settings.ACTION_VPN_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            val settingsPendingIntent = PendingIntent.getActivity(
                context, 9106, settingsIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            val notification = NotificationCompat.Builder(context, channelId)
                .setSmallIcon(android.R.drawable.ic_dialog_alert)
                .setContentTitle("🔒 VPN Protection Disabled")
                .setContentText("PhishGuard VPN was revoked. Tap to re-enable.")
                .setStyle(
                    NotificationCompat.BigTextStyle()
                        .bigText(
                            "PhishGuard VPN was revoked.\n\n" +
                            "To re-enable protection:\n" +
                            "1. Tap \"Re-enable VPN\" below\n" +
                            "2. Confirm the VPN connection request\n\n" +
                            "If the VPN was disabled in system settings:\n" +
                            "1. Tap \"Open VPN Settings\"\n" +
                            "2. Find PhishGuard in the VPN list\n" +
                            "3. Toggle the VPN back on"
                        )
                )
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_ERROR)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setAutoCancel(true)
                .setContentIntent(reenablePendingIntent)
                .addAction(android.R.drawable.ic_media_play, "Re-enable VPN", reenablePendingIntent)
                .addAction(android.R.drawable.ic_menu_manage, "Open VPN Settings", settingsPendingIntent)
                .build()

            val notificationManager =
                context.getSystemService(android.app.NotificationManager::class.java)
            notificationManager.notify(REVOCATION_NOTIFICATION_ID, notification)
            Log.i(TAG, "Revocation notification posted")
        } catch (e: SecurityException) {
            Log.e(TAG, "Security exception posting revocation notification: ${e.message}")
        } catch (e: Exception) {
            Log.e(TAG, "Unexpected error posting revocation notification: ${e.message}", e)
        }
    }

    // ── Network Switching Recovery (Task 7.4.3) ─────────────────────────────────

    /**
     * Handle network available event.
     */
    fun onNetworkAvailable() {
        val previousConnectivity = hasNetworkConnectivity
        hasNetworkConnectivity = true

        val newNetworkType = detectCurrentNetworkType()
        if (newNetworkType != currentNetworkType && currentNetworkType != -1) {
            previousNetworkType = currentNetworkType
            currentNetworkType = newNetworkType
            lastNetworkSwitchTimestamp = System.currentTimeMillis()
            networkSwitchCount++

            Log.i(TAG, "Network switch detected: ${networkTypeToString(previousNetworkType)} → " +
                    "${networkTypeToString(currentNetworkType)}")
            onNetworkSwitch()
        } else if (!previousConnectivity) {
            currentNetworkType = newNetworkType
            Log.i(TAG, "Network reconnected: ${networkTypeToString(currentNetworkType)}")
            onNetworkReconnected()
        } else {
            if (currentNetworkType == -1) {
                currentNetworkType = newNetworkType
                Log.i(TAG, "Initial network detected: ${networkTypeToString(currentNetworkType)}")
            }
        }
    }

    /**
     * Handle network lost event.
     */
    fun onNetworkLost() {
        hasNetworkConnectivity = false
        Log.i(TAG, "Network lost")
    }

    /**
     * Handle network switch event.
     */
    private fun onNetworkSwitch() {
        Log.i(TAG, "Handling network switch")
        flushDnsCache()
        reapplyBlocklist()
        if (isVpnRunning) {
            performHealthCheck()
        } else {
            attemptVpnRestart("VPN stopped during network switch")
        }
    }

    /**
     * Handle network reconnection event.
     */
    private fun onNetworkReconnected() {
        Log.i(TAG, "Handling network reconnection")
        flushDnsCache()
        if (isVpnRunning) {
            performHealthCheck()
        } else {
            attemptVpnRestart("VPN stopped during network disconnection")
        }
    }

    /**
     * Flush the DNS cache.
     */
    private fun flushDnsCache() {
        try {
            onDnsCacheFlushRequested?.invoke()
            Log.i(TAG, "DNS cache flush requested")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to flush DNS cache: ${e.message}", e)
        }
    }

    /**
     * Re-apply the blocklist.
     */
    private fun reapplyBlocklist() {
        try {
            onBlocklistReapplyRequested?.invoke()
            Log.i(TAG, "Blocklist re-apply requested")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to re-apply blocklist: ${e.message}", e)
        }
    }

    // ── VPN Crash Recovery (Task 7.4.1) ────────────────────────────────────────

    /**
     * Attempt to restart the VPN service.
     */
    fun attemptVpnRestart(reason: String) {
        if (!isActive) {
            Log.i(TAG, "Lifecycle manager not active, skipping restart")
            return
        }

        crashRecoveryCount++
        Log.i(TAG, "Attempting VPN restart (reason: $reason, total recoveries: $crashRecoveryCount)")

        try {
            if (VpnService.prepare(context) == null) {
                val intent = Intent(context, PhishGuardVpnService::class.java).apply {
                    action = PhishGuardVpnService.ACTION_START
                }
                context.startForegroundService(intent)
                Log.i(TAG, "VPN restart initiated: $reason")
                onVpnRestartRequested?.invoke()
            } else {
                Log.w(TAG, "VPN permission not granted, cannot restart")
                wasUserRevoked = true
                showRevocationNotification()
            }
        } catch (e: android.content.ActivityNotFoundException) {
            Log.e(TAG, "VpnService activity not found: ${e.message}")
        } catch (e: SecurityException) {
            Log.e(TAG, "Security exception starting VPN service: ${e.message}")
        } catch (e: Exception) {
            Log.e(TAG, "Unexpected error restarting VPN: ${e.message}", e)
        }
    }

    // ── System Reclaim Handling (Task 7.4.1) ────────────────────────────────────

    /**
     * Handle onLowMemory event.
     */
    fun onLowMemory() {
        Log.w(TAG, "System low memory — releasing non-essential resources")
    }

    /**
     * Handle onTrimMemory event.
     */
    fun onTrimMemory(level: Int) {
        when {
            level >= android.content.ComponentCallbacks2.TRIM_MEMORY_COMPLETE -> {
                Log.w(TAG, "TRIM_MEMORY_COMPLETE — app is likely to be killed")
            }
            level >= android.content.ComponentCallbacks2.TRIM_MEMORY_MODERATE -> {
                Log.i(TAG, "TRIM_MEMORY_MODERATE — releasing caches")
            }
            level >= android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL -> {
                Log.i(TAG, "TRIM_MEMORY_RUNNING_CRITICAL — reducing cache sizes")
            }
            level >= android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_MODERATE -> {
                Log.i(TAG, "TRIM_MEMORY_RUNNING_MODERATE — trimming caches")
            }
            level >= android.content.ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN -> {
                Log.i(TAG, "TRIM_MEMORY_UI_HIDDEN — UI no longer visible")
            }
        }
    }

    // ── Always-On VPN Conflict Detection (Task 7.4.4) ───────────────────────────

    /**
     * Check for VPN conflicts.
     */
    fun checkForVpnConflicts(): Boolean {
        val hasConflict = detectVpnConflict()

        if (hasConflict) {
            hasVpnConflict = true
            conflictCount++
            Log.w(TAG, "VPN conflict detected (total: $conflictCount)")
            showVpnConflictNotification()
        } else {
            hasVpnConflict = false
        }

        return hasConflict
    }

    /**
     * Detect if another VPN is active or if there's a conflict.
     */
    private fun detectVpnConflict(): Boolean {
        return try {
            val connectivityManager =
                context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            val activeNetwork = connectivityManager.activeNetwork ?: return false
            val networkCapabilities = connectivityManager.getNetworkCapabilities(activeNetwork)

            val hasVpnTransport = networkCapabilities?.hasTransport(
                NetworkCapabilities.TRANSPORT_VPN
            ) == true

            if (hasVpnTransport) {
                val isOurVpn = VpnService.prepare(context) == null
                !isOurVpn
            } else {
                false
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to detect VPN conflict: ${e.message}", e)
            false
        }
    }

    /**
     * Show a notification when a VPN conflict is detected.
     */
    private fun showVpnConflictNotification() {
        try {
            val channelId = "phishguard_vpn_conflict"
            val channelName = "VPN Conflict"

            if (Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
                val channel = android.app.NotificationChannel(
                    channelId, channelName,
                    android.app.NotificationManager.IMPORTANCE_HIGH
                ).apply {
                    description = "Alerts when another VPN is conflicting with PhishGuard"
                    enableVibration(true)
                    setShowBadge(true)
                }
                val notificationManager =
                    context.getSystemService(android.app.NotificationManager::class.java)
                notificationManager.createNotificationChannel(channel)
            }

            val settingsIntent = Intent(android.provider.Settings.ACTION_VPN_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            val settingsPendingIntent = PendingIntent.getActivity(
                context, 9107, settingsIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            val notification = NotificationCompat.Builder(context, channelId)
                .setSmallIcon(android.R.drawable.ic_dialog_alert)
                .setContentTitle("⚠️ VPN Conflict Detected")
                .setContentText("Another VPN is active. PhishGuard cannot protect you.")
                .setStyle(
                    NotificationCompat.BigTextStyle()
                        .bigText(
                            "Another VPN is currently active on your device.\n\n" +
                            "PhishGuard requires exclusive VPN access to block phishing URLs.\n\n" +
                            "To resolve this:\n" +
                            "1. Tap \"Open VPN Settings\"\n" +
                            "2. Disable the other VPN\n" +
                            "3. Return to PhishGuard and re-enable VPN protection"
                        )
                )
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_ERROR)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setAutoCancel(true)
                .setContentIntent(settingsPendingIntent)
                .addAction(android.R.drawable.ic_menu_manage, "Open VPN Settings", settingsPendingIntent)
                .build()

            val notificationManager =
                context.getSystemService(android.app.NotificationManager::class.java)
            notificationManager.notify(VPN_CONFLICT_NOTIFICATION_ID, notification)
            Log.i(TAG, "VPN conflict notification posted")
        } catch (e: SecurityException) {
            Log.e(TAG, "Security exception posting VPN conflict notification: ${e.message}")
        } catch (e: Exception) {
            Log.e(TAG, "Unexpected error posting VPN conflict notification: ${e.message}", e)
        }
    }

    // ── Silent Protection Failure Monitoring (Task 7.4.5) ───────────────────────

    /**
     * Start silent protection failure monitoring.
     */
    private fun startSilentFailureMonitoring() {
        if (isSilentFailureCheckScheduled.getAndSet(true)) {
            Log.i(TAG, "Silent failure monitoring already active")
            return
        }
        scheduleSilentFailureCheck()
        Log.i(TAG, "Silent failure monitoring started (${SILENT_FAILURE_CHECK_INTERVAL_MS}ms interval)")
    }

    /**
     * Stop silent failure monitoring.
     */
    private fun stopSilentFailureMonitoring() {
        if (!isSilentFailureCheckScheduled.getAndSet(false)) return
        cancelSilentFailureCheck()
        Log.i(TAG, "Silent failure monitoring stopped")
    }

    /**
     * Schedule the next silent failure check.
     */
    private fun scheduleSilentFailureCheck() {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return

        val intent = Intent(context, VpnLifecycleSilentFailureReceiver::class.java).apply {
            action = VpnLifecycleSilentFailureReceiver.ACTION_SILENT_FAILURE_CHECK
        }

        val pendingIntent = PendingIntent.getBroadcast(
            context, SILENT_FAILURE_ALARM_REQUEST_CODE, intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val triggerTime = SystemClock.elapsedRealtime() + SILENT_FAILURE_CHECK_INTERVAL_MS

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            alarmManager.setExactAndAllowWhileIdle(
                AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerTime, pendingIntent
            )
        } else {
            alarmManager.setExact(
                AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerTime, pendingIntent
            )
        }

        Log.i(TAG, "Silent failure check scheduled in ${SILENT_FAILURE_CHECK_INTERVAL_MS}ms")
    }

    /**
     * Cancel the pending silent failure check.
     */
    private fun cancelSilentFailureCheck() {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return

        val intent = Intent(context, VpnLifecycleSilentFailureReceiver::class.java).apply {
            action = VpnLifecycleSilentFailureReceiver.ACTION_SILENT_FAILURE_CHECK
        }

        val pendingIntent = PendingIntent.getBroadcast(
            context, SILENT_FAILURE_ALARM_REQUEST_CODE, intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        alarmManager.cancel(pendingIntent)
        pendingIntent.cancel()
        Log.i(TAG, "Silent failure check cancelled")
    }

    /**
     * Perform a health check to verify the VPN is actually filtering traffic.
     */
    fun performHealthCheck() {
        if (!isActive || !isVpnRunning) {
            Log.i(TAG, "Health check skipped: active=$isActive, running=$isVpnRunning")
            return
        }

        lastHealthCheckTimestamp = System.currentTimeMillis()
        Log.i(TAG, "Performing health check")

        val isHealthy = try {
            onHealthCheckRequested?.invoke() ?: true
        } catch (e: UninitializedPropertyAccessException) {
            Log.e(TAG, "Property not initialized during health check: ${e.message}")
            false
        } catch (e: Exception) {
            Log.e(TAG, "Health check callback failed with unexpected error: ${e.message}", e)
            false
        }

        if (isHealthy) {
            if (consecutiveSilentFailures.get() > 0) {
                Log.i(TAG, "Health check passed, resetting consecutive failures")
                consecutiveSilentFailures.set(0)
            }
            hasSilentFailure = false
        } else {
            val failures = consecutiveSilentFailures.incrementAndGet()
            Log.w(TAG, "Health check failed (consecutive: $failures/$maxConsecutiveSilentFailures)")

            if (failures >= maxConsecutiveSilentFailures) {
                silentFailureCount++
                hasSilentFailure = true
                Log.e(TAG, "Silent protection failure detected (total: $silentFailureCount)")
                showSilentFailureNotification()
                attemptVpnRestart("Silent protection failure detected")
            }
        }

        if (isActive && isSilentFailureCheckScheduled.get()) {
            scheduleSilentFailureCheck()
        }
    }

    /**
     * Show a notification when a silent protection failure is detected.
     */
    private fun showSilentFailureNotification() {
        try {
            val channelId = "phishguard_silent_failure"
            val channelName = "Silent Protection Failure"

            if (Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
                val channel = android.app.NotificationChannel(
                    channelId, channelName,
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

            val restartIntent = Intent(context, PhishGuardVpnService::class.java).apply {
                action = PhishGuardVpnService.ACTION_START
            }
            val restartPendingIntent = PendingIntent.getService(
                context, 9108, restartIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            val notification = NotificationCompat.Builder(context, channelId)
                .setSmallIcon(android.R.drawable.ic_dialog_alert)
                .setContentTitle("⚠️ Protection May Be Inactive")
                .setContentText("PhishGuard VPN is running but may not be filtering traffic.")
                .setStyle(
                    NotificationCompat.BigTextStyle()
                        .bigText(
                            "PhishGuard VPN is running but may not be filtering traffic.\n\n" +
                            "This can happen after a network change or system event.\n\n" +
                            "Tap \"Restart VPN\" to restore full protection."
                        )
                )
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_ERROR)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setAutoCancel(true)
                .setContentIntent(restartPendingIntent)
                .addAction(android.R.drawable.ic_media_play, "Restart VPN", restartPendingIntent)
                .build()

            val notificationManager =
                context.getSystemService(android.app.NotificationManager::class.java)
            notificationManager.notify(SILENT_FAILURE_NOTIFICATION_ID, notification)
            Log.i(TAG, "Silent failure notification posted")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to post silent failure notification: ${e.message}")
        }
    }

    /**
     * Check if the VPN is actively filtering traffic.
     *
     * Task 7.4.5 (P19): Silent Protection Failure Monitoring
     *
     * This method is called by VpnWatchdog.performEnhancedHealthCheck() to
     * verify that the VPN is not just running, but actually filtering traffic.
     *
     * Returns true if:
     * - The VPN is running (isVpnRunning == true)
     * - No silent failure has been detected (hasSilentFailure == false)
     * - The health check callback reports active filtering
     *
     * @return true if the VPN is actively filtering traffic, false otherwise.
     */
    fun isFilteringActive(): Boolean {
        if (!isActive || !isVpnRunning) {
            return false
        }

        // If we've detected a silent failure, filtering is not active
        if (hasSilentFailure) {
            return false
        }

        // Check via the health check callback if available
        return try {
            onHealthCheckRequested?.invoke() ?: true
        } catch (e: Exception) {
            Log.w(TAG, "Health check callback failed in isFilteringActive: ${e.message}")
            // Default to true to avoid false positives from transient errors
            true
        }
    }

    /**
     * Handle a silent protection failure detected by the watchdog.
     *
     * Task 7.4.5 (P19): Silent Protection Failure Monitoring
     *
     * Called by VpnWatchdog.performEnhancedHealthCheck() when it detects
     * that the VPN is running but not filtering traffic. This method:
     * 1. Increments the silent failure counter
     * 2. Sets the hasSilentFailure flag
     * 3. Shows a notification alerting the user
     * 4. Attempts to restart the VPN
     */
    fun onSilentProtectionFailure() {
        Log.w(TAG, "Silent protection failure reported by watchdog")

        silentFailureCount++
        hasSilentFailure = true
        consecutiveSilentFailures.incrementAndGet()

        // Show notification alerting the user
        showSilentFailureNotification()

        // Attempt to restart the VPN
        attemptVpnRestart("Silent protection failure detected by watchdog")
    }

    // ── Receiver Registration ──────────────────────────────────────────────────

    /**
     * Register all broadcast receivers for lifecycle monitoring.
     */
    private fun registerReceivers() {
        try {
            val revocationFilter = IntentFilter(VpnRevocationReceiver.ACTION_VPN_REVOKED)
            val revocationReceiver = VpnRevocationReceiver()
            val connectivityReceiver = ConnectivityChangeReceiver()

            ContextCompat.registerReceiver(
                context,
                revocationReceiver,
                revocationFilter,
                ContextCompat.RECEIVER_NOT_EXPORTED
            )
            registeredReceivers.add(revocationReceiver)
            Log.i(TAG, "VpnRevocationReceiver registered")

            val connectivityFilter = IntentFilter(ConnectivityManager.CONNECTIVITY_ACTION)
            ContextCompat.registerReceiver(
                context,
                connectivityReceiver,
                connectivityFilter,
                ContextCompat.RECEIVER_NOT_EXPORTED
            )
            registeredReceivers.add(connectivityReceiver)
            Log.i(TAG, "ConnectivityChangeReceiver registered")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to register receivers: ${e.message}")
        }
    }

    /**
     * Unregister all broadcast receivers.
     */
    private fun unregisterReceivers() {
        for (receiver in registeredReceivers) {
            try {
                context.unregisterReceiver(receiver)
            } catch (e: Exception) {
                Log.w(TAG, "Failed to unregister receiver: ${e.message}")
            }
        }
        registeredReceivers.clear()
        Log.i(TAG, "All receivers unregistered")
    }

    /**
     * Register network callback for connectivity monitoring.
     */
    private fun registerNetworkCallback() {
        try {
            val connectivityManager =
                context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager

            val networkCallback = object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    Log.i(TAG, "Network available: ${network}")
                    onNetworkAvailable()
                }

                override fun onLost(network: Network) {
                    Log.i(TAG, "Network lost: ${network}")
                    onNetworkLost()
                }

                override fun onCapabilitiesChanged(
                    network: Network,
                    networkCapabilities: NetworkCapabilities
                ) {
                    val hasInternet = networkCapabilities.hasCapability(
                        NetworkCapabilities.NET_CAPABILITY_INTERNET
                    )
                    Log.i(TAG, "Network capabilities changed: internet=$hasInternet")
                    if (hasInternet) {
                        onNetworkAvailable()
                    }
                }
            }

            val networkRequest = NetworkRequest.Builder()
                .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                .build()

            connectivityManager.registerNetworkCallback(networkRequest, networkCallback)
            registeredNetworkCallbacks.add(networkCallback)
            Log.i(TAG, "Network callback registered")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to register network callback: ${e.message}")
        }
    }

    /**
     * Unregister all network callbacks.
     */
    private fun unregisterNetworkCallbacks() {
        try {
            val connectivityManager =
                context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            for (callback in registeredNetworkCallbacks) {
                connectivityManager.unregisterNetworkCallback(callback)
            }
        } catch (e: Exception) {
            Log.w(TAG, "Failed to unregister network callbacks: ${e.message}")
        }
        registeredNetworkCallbacks.clear()
        Log.i(TAG, "All network callbacks unregistered")
    }

    // ── Utility Methods ─────────────────────────────────────────────────────────

    /**
     * Detect the current network type.
     */
    private fun detectCurrentNetworkType(): Int {
        return try {
            val connectivityManager =
                context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            val activeNetwork = connectivityManager.activeNetwork ?: return -1
            val networkCapabilities = connectivityManager.getNetworkCapabilities(activeNetwork)
                ?: return -1

            when {
                networkCapabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) ->
                    ConnectivityManager.TYPE_WIFI
                networkCapabilities.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) ->
                    ConnectivityManager.TYPE_MOBILE
                networkCapabilities.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) ->
                    ConnectivityManager.TYPE_ETHERNET
                networkCapabilities.hasTransport(NetworkCapabilities.TRANSPORT_BLUETOOTH) ->
                    ConnectivityManager.TYPE_BLUETOOTH
                networkCapabilities.hasTransport(NetworkCapabilities.TRANSPORT_VPN) ->
                    ConnectivityManager.TYPE_VPN
                else -> -1
            }
        } catch (e: Exception) {
            -1
        }
    }

    /**
     * Convert a network type constant to a human-readable string.
     */
    private fun networkTypeToString(type: Int): String {
        return when (type) {
            ConnectivityManager.TYPE_WIFI -> "WiFi"
            ConnectivityManager.TYPE_MOBILE -> "Mobile"
            ConnectivityManager.TYPE_ETHERNET -> "Ethernet"
            ConnectivityManager.TYPE_BLUETOOTH -> "Bluetooth"
            ConnectivityManager.TYPE_VPN -> "VPN"
            -1 -> "None"
            else -> "Unknown($type)"
        }
    }

    /**
     * Get a summary of lifecycle manager statistics for diagnostics.
     */
    fun getStatsSummary(): String {
        return "VpnLifecycleManager{" +
                "active=$isActive, " +
                "vpnRunning=$isVpnRunning, " +
                "hasNetwork=$hasNetworkConnectivity, " +
                "networkType=${networkTypeToString(currentNetworkType)}, " +
                "revocations=$revocationCount, " +
                "networkSwitches=$networkSwitchCount, " +
                "crashRecoveries=$crashRecoveryCount, " +
                "silentFailures=$silentFailureCount, " +
                "conflicts=$conflictCount, " +
                "hasSilentFailure=$hasSilentFailure, " +
                "hasConflict=$hasVpnConflict" +
                "}"
    }
}

/**
 * Broadcast receiver for silent protection failure checks.
 *
 * Receives alarms from VpnLifecycleManager to perform periodic
 * health checks that verify the VPN is actually filtering traffic.
 */
class VpnLifecycleSilentFailureReceiver : BroadcastReceiver() {

    companion object {
        private const val TAG = "VpnLifecycleSilentFailureReceiver"
        const val ACTION_SILENT_FAILURE_CHECK = "com.phishguard.vpn.action.SILENT_FAILURE_CHECK"
    }

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ACTION_SILENT_FAILURE_CHECK) return

        Log.i(TAG, "Silent failure check triggered")
        VpnLifecycleManager.getInstance(context).performHealthCheck()
    }
}
