/**
 * VPN status manager for PhishGuard VPN service.
 *
 * AGENT_ANDROID — Sprint 17: Local VPN/DNS URL Blocker (S17-T7)
 * AGENT_ANDROID — Sprint 18: Singleton notification management & StateFlow integration
 *
 * Manages VPN status state, persistent notifications, and quick controls.
 * Provides status indicators for the app UI and notification shade.
 *
 * Architecture (Sprint 18 Hardening):
 * - SINGLE SOURCE OF TRUTH for all VPN notifications. PhishGuardVpnService
 *   delegates all notification creation/updates to this manager.
 * - Exposes StateFlow for real-time Dashboard UI updates.
 * - Provides createVpnNotification() for the VpnService's startForeground() call.
 * - All state transitions are unified through updateState().
 */
package com.phishguard.vpn

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import com.phishguard.MainActivity
import com.phishguard.ui.vpn.VpnStatsActivity
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * VPN status states (legacy enum for backward compatibility).
 */
enum class VpnStatus {
    /** VPN is active and blocking URLs. */
    ACTIVE,
    /** VPN is paused (temporarily disabled). */
    PAUSED,
    /** VPN encountered an error. */
    ERROR,
    /** VPN is not running. */
    DISABLED
}

/**
 * VPN state enum used by PhishGuardVpnService for state transitions.
 * This is the canonical state representation that maps to VpnStatus
 * for backward compatibility.
 */
enum class VpnState {
    /** VPN is not running. */
    DISCONNECTED,
    /** VPN is starting up. */
    CONNECTING,
    /** VPN is active and intercepting traffic. */
    CONNECTED,
    /** VPN is paused (temporarily stopped). */
    PAUSED,
    /** VPN encountered an error. */
    ERROR
}

/**
 * Manages VPN status, notifications, and quick controls.
 *
 * This is the SINGLE SOURCE OF TRUTH for VPN state and notifications.
 * All components (PhishGuardVpnService, Dashboard, VpnBroadcastReceiver)
 * interact through this manager.
 */
class VpnStatusManager(
    private val context: Context
) {
    companion object {
        const val CHANNEL_ID_VPN_STATUS = "vpn_status"
        const val NOTIFICATION_ID_VPN_STATUS = 1001
        const val VPN_NOTIFICATION_ID = 1003
        const val ACTION_PAUSE_VPN = "com.phishguard.action.PAUSE_VPN"
        const val ACTION_RESUME_VPN = "com.phishguard.action.RESUME_VPN"
        const val ACTION_STOP_VPN = "com.phishguard.action.STOP_VPN"
        const val ACTION_VIEW_STATS = "com.phishguard.action.VIEW_STATS"
        const val ACTION_VIEW_SETTINGS = "com.phishguard.action.VIEW_SETTINGS"
        const val CHANNEL_ID_ALERTS = "phishguard_alerts"
        const val NOTIFICATION_ID_BLOCKING_ALERT = 2001

        /** S18-T8: Proactive Badge Controls */
        const val ACTION_PAUSE_BADGES = "com.phishguard.action.PAUSE_BADGES"
        const val ACTION_RESUME_BADGES = "com.phishguard.action.RESUME_BADGES"
    }

    private val notificationManager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    // ── StateFlow for Dashboard UI (Sprint 18) ─────────────────────────────────

    private val _vpnState = MutableStateFlow(VpnState.DISCONNECTED)
    val vpnState: StateFlow<VpnState> = _vpnState.asStateFlow()

    private val _statusMessage = MutableStateFlow("")
    val statusMessage: StateFlow<String> = _statusMessage.asStateFlow()

    /** Current VPN status (legacy). */
    var status: VpnStatus = VpnStatus.DISABLED
        private set

    /** Number of browsers being monitored. */
    var monitoredBrowserCount: Int = 0

    /** VPN pause end time (epoch millis), or 0 if not paused. */
    var pauseEndTime: Long = 0L

    /** Pause duration in milliseconds (default: 30 minutes). */
    var pauseDurationMs: Long = 30 * 60 * 1000L

    /** Error message when status is ERROR. */
    var errorMessage: String? = null

    /** Whether threat badges are currently paused (S18-T8). */
    var isBadgesPaused: Boolean = false
        private set

    // ── Statistics ─────────────────────────────────────────────────────────────

    /** Number of domains blocked. */
    var domainsBlocked: Int = 0
        private set

    /** Number of domains allowed. */
    var domainsAllowed: Int = 0
        private set

    /** Total data processed in bytes. */
    var totalDataProcessed: Long = 0L
        private set

    /** VPN uptime in milliseconds. */
    var uptimeMs: Long = 0L
        private set

    /** Start time for uptime tracking. */
    private var startTimeMs: Long = 0L

    /** Accumulated uptime before current session. */
    private var accumulatedUptimeMs: Long = 0L

    /** Status change listeners. */
    private val listeners = mutableListOf<(VpnStatus) -> Unit>()

    // ── Unified State Transition (Sprint 18) ───────────────────────────────────

    /**
     * Unified state transition method called by PhishGuardVpnService.
     * Updates both the internal VpnState Flow and the legacy VpnStatus,
     * and manages the persistent notification.
     *
     * @param newState The new VPN state.
     * @param message Optional status message.
     */
    fun updateState(newState: VpnState, message: String = "") {
        _vpnState.value = newState
        _statusMessage.value = message

        when (newState) {
            VpnState.DISCONNECTED -> {
                status = VpnStatus.DISABLED
                pauseEndTime = 0L
                errorMessage = null
                if (startTimeMs > 0) {
                    accumulatedUptimeMs += SystemClock.elapsedRealtime() - startTimeMs
                }
                uptimeMs = accumulatedUptimeMs
                accumulatedUptimeMs = 0L
                startTimeMs = 0L
                cancelNotification()
            }
            VpnState.CONNECTING -> {
                status = VpnStatus.ACTIVE
                // Don't show notification for connecting state
            }
            VpnState.CONNECTED -> {
                status = VpnStatus.ACTIVE
                pauseEndTime = 0L
                startTimeMs = SystemClock.elapsedRealtime()
                updateNotification()
            }
            VpnState.PAUSED -> {
                status = VpnStatus.PAUSED
                pauseEndTime = System.currentTimeMillis() + pauseDurationMs
                if (startTimeMs > 0) {
                    accumulatedUptimeMs += SystemClock.elapsedRealtime() - startTimeMs
                }
                updateNotification()
            }
            VpnState.ERROR -> {
                status = VpnStatus.ERROR
                errorMessage = message
                updateNotification()
            }
        }
        notifyListeners()
    }

    // ── Legacy API (backward compatible) ───────────────────────────────────────

    /**
     * Start the VPN (transition to ACTIVE).
     */
    fun start() {
        updateState(VpnState.CONNECTED, "VPN started")
    }

    /**
     * Pause the VPN (transition to PAUSED).
     */
    fun pause() {
        if (status != VpnStatus.ACTIVE) return
        updateState(VpnState.PAUSED, "VPN paused")
    }

    /**
     * Resume the VPN (transition back to ACTIVE).
     */
    fun resume() {
        if (status != VpnStatus.PAUSED) return
        updateState(VpnState.CONNECTED, "VPN resumed")
    }

    /**
     * Stop the VPN (transition to DISABLED).
     */
    fun stop() {
        if (status == VpnStatus.DISABLED) return
        updateState(VpnState.DISCONNECTED, "VPN stopped")
    }

    /**
     * Set an error state.
     *
     * @param message The error message.
     */
    fun setError(message: String) {
        updateState(VpnState.ERROR, message)
    }

    /**
     * Recover from error state (transition back to ACTIVE).
     */
    fun recover() {
        if (status != VpnStatus.ERROR) return
        updateState(VpnState.CONNECTED, "VPN recovered")
    }

    /**
     * Record a blocked domain.
     */
    fun recordBlock(domain: String) {
        domainsBlocked++
    }

    /**
     * Record an allowed domain.
     */
    fun recordAllow(domain: String) {
        domainsAllowed++
    }

    /**
     * Record data processed.
     */
    fun recordData(bytes: Long) {
        totalDataProcessed += bytes
    }

    /**
     * Reset all statistics.
     */
    fun resetStats() {
        domainsBlocked = 0
        domainsAllowed = 0
        totalDataProcessed = 0L
        uptimeMs = 0L
        accumulatedUptimeMs = 0L
    }

    /**
     * Add a status change listener.
     */
    fun addListener(listener: (VpnStatus) -> Unit) {
        listeners.add(listener)
    }

    /**
     * Remove a status change listener.
     */
    fun removeListener(listener: (VpnStatus) -> Unit) {
        listeners.remove(listener)
    }

    /**
     * Notify all listeners of a status change.
     */
    private fun notifyListeners() {
        for (listener in listeners) {
            listener(status)
        }
    }

    // ── Notification Management ────────────────────────────────────────────────

    /**
     * Create the VPN status notification channel.
     */
    fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val channel = NotificationChannel(
            CHANNEL_ID_VPN_STATUS,
            "VPN Status",
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Shows PhishGuard VPN status"
            setShowBadge(false)
        }
        notificationManager.createNotificationChannel(channel)

        // Create Alert channel (High Importance for Full-Screen Intent)
        val alertChannel = NotificationChannel(
            CHANNEL_ID_ALERTS,
            "Security Alerts",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Shows PhishGuard security warnings"
            setBypassDnd(true)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
        notificationManager.createNotificationChannel(alertChannel)
    }

    /**
     * Create a VPN notification for use with startForeground().
     * Called by PhishGuardVpnService when starting the foreground service.
     *
     * This method delegates to buildNotification() to ensure consistency
     * between the foreground notification and the status notification.
     * Previously this was a separate implementation that could diverge
     * from buildNotification() (e.g., missing pause/resume actions).
     *
     * @param context The service context.
     * @param browserCount Number of browsers being monitored.
     * @return A Notification for the foreground service.
     */
    fun createVpnNotification(context: Context, browserCount: Int): Notification {
        monitoredBrowserCount = browserCount
        // Delegate to the shared buildNotification() to ensure consistency
        return buildNotification() ?: run {
            // Fallback: create a minimal notification if buildNotification() returns null
            // (which happens when status is DISABLED)
            NotificationCompat.Builder(context, CHANNEL_ID_VPN_STATUS)
                .setContentTitle("PhishGuard VPN Active")
                .setContentText("Blocking unsafe URLs in $browserCount browsers")
                .setSmallIcon(android.R.drawable.presence_online)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setOngoing(true)
                .setSilent(true)
                .build()
        }
    }

    /**
     * Update VPN status to ACTIVE.
     */
    fun onVpnStarted() {
        updateState(VpnState.CONNECTED, "VPN started")
    }

    /**
     * Update VPN status to PAUSED.
     */
    fun onVpnPaused() {
        updateState(VpnState.PAUSED, "VPN paused")
    }

    /**
     * Resume VPN from paused state.
     */
    fun onVpnResumed() {
        updateState(VpnState.CONNECTED, "VPN resumed")
    }

    /**
     * Set the badge pause state and update notification.
     */
    fun setBadgesPaused(paused: Boolean) {
        isBadgesPaused = paused
        updateNotification()
    }

    /**
     * Update VPN status to ERROR.
     */
    fun onVpnError(message: String) {
        updateState(VpnState.ERROR, message)
    }

    /**
     * Update VPN status to DISABLED.
     */
    fun onVpnStopped() {
        updateState(VpnState.DISCONNECTED, "VPN stopped")
    }

    /**
     * Check if the VPN pause has expired.
     */
    fun isPauseExpired(): Boolean {
        if (status != VpnStatus.PAUSED) return false
        if (pauseEndTime == 0L) return false
        return System.currentTimeMillis() >= pauseEndTime
    }

    /**
     * Update the persistent VPN status notification.
     */
    fun updateNotification() {
        val notification = buildNotification()
        if (notification != null) {
            notificationManager.notify(NOTIFICATION_ID_VPN_STATUS, notification)
        }
    }

    /**
     * Cancel the VPN status notification.
     */
    fun cancelNotification() {
        notificationManager.cancel(NOTIFICATION_ID_VPN_STATUS)
    }

    /**
     * Build the VPN status notification.
     */
    private fun buildNotification(): Notification? {
        val title: String
        val body: String
        val icon: Int
        val priority: Int

        when (status) {
            VpnStatus.ACTIVE -> {
                title = "PhishGuard VPN Active"
                body = "Blocking unsafe URLs in $monitoredBrowserCount browsers"
                icon = android.R.drawable.presence_online
                priority = NotificationCompat.PRIORITY_LOW
            }
            VpnStatus.PAUSED -> {
                val remainingMinutes = ((pauseEndTime - System.currentTimeMillis()) / 60000).coerceAtLeast(0)
                title = "PhishGuard VPN Paused"
                body = if (remainingMinutes > 0) "Resumes in $remainingMinutes minutes" else "Resuming..."
                icon = android.R.drawable.presence_offline
                priority = NotificationCompat.PRIORITY_LOW
            }
            VpnStatus.ERROR -> {
                title = "PhishGuard VPN Error"
                body = errorMessage ?: "An error occurred"
                icon = android.R.drawable.presence_busy
                priority = NotificationCompat.PRIORITY_HIGH
            }
            VpnStatus.DISABLED -> return null
        }

        val pauseIntent = PendingIntent.getBroadcast(
            context, 0,
            Intent(ACTION_PAUSE_VPN).setPackage(context.packageName),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val resumeIntent = PendingIntent.getBroadcast(
            context, 1,
            Intent(ACTION_RESUME_VPN).setPackage(context.packageName),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val stopIntent = PendingIntent.getBroadcast(
            context, 2,
            Intent(ACTION_STOP_VPN).setPackage(context.packageName),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val statsIntent = PendingIntent.getActivity(
            context, 3,
            Intent(context, VpnStatsActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val settingsIntent = PendingIntent.getActivity(
            context, 4,
            Intent(context, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val builder = NotificationCompat.Builder(context, CHANNEL_ID_VPN_STATUS)
            .setContentTitle(title)
            .setContentText(body)
            .setSmallIcon(icon)
            .setPriority(priority)
            .setOngoing(status == VpnStatus.ACTIVE || status == VpnStatus.PAUSED)
            .setSilent(true)

        when (status) {
            VpnStatus.ACTIVE -> {
                builder.addAction(android.R.drawable.ic_media_pause, "Pause VPN", pauseIntent)
                
                // ── S18-T8: Badge Pause Toggle ──────────────────────────────
                if (isBadgesPaused) {
                    val resumeBadgesIntent = PendingIntent.getBroadcast(
                        context, 10,
                        Intent(ACTION_RESUME_BADGES).setPackage(context.packageName),
                        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                    )
                    builder.addAction(android.R.drawable.ic_media_play, "Show Badges", resumeBadgesIntent)
                } else {
                    val pauseBadgesIntent = PendingIntent.getBroadcast(
                        context, 11,
                        Intent(ACTION_PAUSE_BADGES).setPackage(context.packageName),
                        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                    )
                    builder.addAction(android.R.drawable.ic_media_pause, "Hide Badges", pauseBadgesIntent)
                }
                
                builder.addAction(android.R.drawable.ic_menu_info_details, "Stats", statsIntent)
            }
            VpnStatus.PAUSED -> {
                builder.addAction(android.R.drawable.ic_media_play, "Resume VPN", resumeIntent)
                builder.addAction(android.R.drawable.ic_menu_close_clear_cancel, "Stop VPN", stopIntent)
            }
            VpnStatus.ERROR -> {
                builder.addAction(android.R.drawable.ic_menu_manage, "Settings", settingsIntent)
            }
            VpnStatus.DISABLED -> {}
        }

        return builder.build()
    }

    /**
     * Get a status display string for the UI.
     */
    fun getStatusDisplayText(): String {
        return when (status) {
            VpnStatus.ACTIVE -> "Active"
            VpnStatus.PAUSED -> "Paused"
            VpnStatus.ERROR -> "Error"
            VpnStatus.DISABLED -> "Disabled"
        }
    }

    /**
     * Get a status color resource for the UI.
     */
    fun getStatusColor(): Int {
        return when (status) {
            VpnStatus.ACTIVE -> 0xFF4CAF50.toInt() // Green
            VpnStatus.PAUSED -> 0xFF9E9E9E.toInt() // Grey
            VpnStatus.ERROR -> 0xFFF44336.toInt() // Red
            VpnStatus.DISABLED -> 0xFF9E9E9E.toInt() // Grey
        }
    }

    /**
     * Show a high-priority blocking notification with a full-screen intent.
     * This is used to bypass Android 12+ background activity launch restrictions
     * by using the setFullScreenIntent pattern.
     *
     * @param detectedUrl The full URL that was blocked.
     * @param domain The domain name that was blocked.
     * @param riskLevel The risk level (CRITICAL, HIGH, etc).
     * @param explanationSummary Brief explanation of why it was blocked.
     * @param sourcePackage The app package that attempted to load the URL.
     * @param scanResultJson Complete scan result for detailed display.
     */
    fun showBlockingNotification(
        detectedUrl: String,
        domain: String,
        riskLevel: String,
        explanationSummary: String,
        sourcePackage: String,
        scanResultJson: String
    ) {
        val intent = Intent(context, com.phishguard.ui.blocked.BlockedUrlOverlayActivity::class.java).apply {
            putExtra(com.phishguard.scanner.NotificationTapInterceptor.EXTRA_DETECTED_URL, detectedUrl)
            putExtra(com.phishguard.scanner.NotificationTapInterceptor.EXTRA_DOMAIN, domain)
            putExtra(com.phishguard.scanner.NotificationTapInterceptor.EXTRA_RISK_LEVEL, riskLevel)
            putExtra(com.phishguard.scanner.NotificationTapInterceptor.EXTRA_EXPLANATION_SUMMARY, explanationSummary)
            putExtra(com.phishguard.scanner.NotificationTapInterceptor.EXTRA_SOURCE_APP, "PhishGuard VPN")
            putExtra(com.phishguard.scanner.NotificationTapInterceptor.EXTRA_SCAN_RESULT_JSON, scanResultJson)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_MULTIPLE_TASK)
        }

        val pendingIntent = PendingIntent.getActivity(
            context,
            domain.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val builder = NotificationCompat.Builder(context, CHANNEL_ID_ALERTS)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle("PhishGuard Blocked a Site")
            .setContentText("Warning: $domain is unsafe and has been blocked.")
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM) // High priority category
            .setFullScreenIntent(pendingIntent, true) // Force full-screen overlay launch
            .setAutoCancel(true)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)

        notificationManager.notify(NOTIFICATION_ID_BLOCKING_ALERT, builder.build())
    }
}
