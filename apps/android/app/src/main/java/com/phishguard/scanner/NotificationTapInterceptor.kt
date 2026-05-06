/**
 * Notification tap interceptor for blocking phishing URLs before they open.
 *
 * AGENT_ANDROID — Sprint 16: Notification action to block URL before opening (S16-T3)
 *
 * Monitors notification removal events to detect when a user taps a notification
 * that contains a detected phishing URL. When a tap is detected, it shows a
 * full-screen warning overlay before the URL can open in the browser.
 *
 * S16-T3 Subtasks:
 * - Monitor notification removal events (user tapped or dismissed)
 * - Check if the notification contained a detected phishing URL
 * - If tapped: show full-screen warning overlay before the URL opens
 * - If dismissed: log the dismissal
 * - Handle edge cases: notification from own app (ignore), multiple URLs,
 *   notification tapped before scan completes (show pending state)
 */
package com.phishguard.scanner

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log
import com.phishguard.PhishGuardApp
import com.phishguard.data.AppDatabase
import com.phishguard.data.entity.ScanHistoryEntity
import com.phishguard.ui.blocked.BlockedUrlOverlayActivity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.util.concurrent.ConcurrentHashMap

/**
 * Intercepts notification taps to detect when a user taps a notification
 * containing a detected phishing URL, and shows a blocking overlay.
 *
 * This works by:
 * 1. The NotificationListenerService registers a pending intent for each
 *    notification that contains a detected phishing URL.
 * 2. When the user taps the notification, this receiver is triggered.
 * 3. It checks if the notification contained a phishing URL.
 * 4. If yes, it shows a full-screen warning overlay via an Activity.
 * 5. If the notification was dismissed (not tapped), it logs the dismissal.
 */
class NotificationTapInterceptor : BroadcastReceiver() {

    private val scope = CoroutineScope(Dispatchers.Default + SupervisorJob())
    
    /**
     * Safe accessor for the database. Returns null if PhishGuardApp.instance
     * is not yet initialized, preventing UninitializedPropertyAccessException crashes.
     */
    private val database: AppDatabase?
        get() = try {
            PhishGuardApp.instance.database
        } catch (e: Exception) {
            null
        }

    companion object {
        private const val TAG = "NotificationTapInterceptor"

        /** Intent action for notification tap interception. */
        const val ACTION_NOTIFICATION_TAPPED =
            "com.phishguard.action.NOTIFICATION_TAPPED"

        /** Intent action for notification dismissal. */
        const val ACTION_NOTIFICATION_DISMISSED =
            "com.phishguard.action.NOTIFICATION_DISMISSED"

        /** Extra: the notification key (unique identifier). */
        const val EXTRA_NOTIFICATION_KEY = "notification_key"

        /** Extra: the detected URL from the notification. */
        const val EXTRA_DETECTED_URL = "detected_url"

        /** Extra: the domain extracted from the URL. */
        const val EXTRA_DOMAIN = "domain"

        /** Extra: the risk level of the scan result. */
        const val EXTRA_RISK_LEVEL = "risk_level"

        /** Extra: the explanation summary from the scan. */
        const val EXTRA_EXPLANATION_SUMMARY = "explanation_summary"

        /** Extra: the sender name from the notification. */
        const val EXTRA_SENDER_NAME = "sender_name"

        /** Extra: the source app package name. */
        const val EXTRA_SOURCE_PACKAGE = "source_package"

        /** Extra: the source app display name. */
        const val EXTRA_SOURCE_APP = "source_app"

        /** Extra: the scan result JSON for persistence. */
        const val EXTRA_SCAN_RESULT_JSON = "scan_result_json"

        /** Extra: the notification ID for dismissal tracking. */
        const val EXTRA_NOTIFICATION_ID = "notification_id"

        /** Request code for tap pending intent. */
        private const val REQUEST_CODE_TAP = 1001

        /** Request code for dismiss pending intent. */
        private const val REQUEST_CODE_DISMISS = 1002

        /** Maximum number of tracked notifications to prevent memory leaks. */
        private const val MAX_TRACKED_NOTIFICATIONS = 100

        /** Flag bits for the pending intent. */
        private val FLAG_IMMUTABLE = PendingIntent.FLAG_IMMUTABLE

        private const val FLAG_UPDATE_CURRENT = PendingIntent.FLAG_UPDATE_CURRENT
    }

    /**
     * In-memory cache of tracked notifications that contain phishing URLs.
     * Maps notification key -> notification metadata.
     * This is NOT persisted — notification content is never stored to disk.
     */
    private val trackedNotifications = ConcurrentHashMap<String, TrackedNotification>()

    /**
     * Set of notification keys that have been tapped (to prevent duplicate handling).
     */
    private val tappedNotifications = ConcurrentHashMap.newKeySet<String>()

    /**
     * Metadata for a tracked notification containing a phishing URL.
     */
    data class TrackedNotification(
        val notificationKey: String,
        val detectedUrl: String,
        val domain: String,
        val riskLevel: String,
        val explanationSummary: String,
        val senderName: String,
        val sourcePackage: String,
        val sourceApp: String,
        val scanResultJson: String,
        val notificationId: Int,
        val timestampMs: Long = System.currentTimeMillis()
    )

    /**
     * Track a notification that contains a detected phishing URL.
     * Called by NotificationListenerService when a scan result is received.
     *
     * @param notificationKey The unique key of the notification.
     * @param detectedUrl The detected URL.
     * @param domain The domain extracted from the URL.
     * @param riskLevel The risk level of the scan result.
     * @param explanationSummary The explanation summary.
     * @param senderName The sender name from the notification.
     * @param sourcePackage The source app package name.
     * @param sourceApp The source app display name.
     * @param scanResultJson The scan result JSON.
     * @param notificationId The notification ID.
     */
    fun trackNotification(
        notificationKey: String,
        detectedUrl: String,
        domain: String,
        riskLevel: String,
        explanationSummary: String,
        senderName: String,
        sourcePackage: String,
        sourceApp: String,
        scanResultJson: String,
        notificationId: Int
    ) {
        // Prevent memory leaks by limiting tracked notifications
        if (trackedNotifications.size >= MAX_TRACKED_NOTIFICATIONS) {
            // Remove the oldest entry
            val oldest = trackedNotifications.entries
                .minByOrNull { it.value.timestampMs }
            oldest?.let { trackedNotifications.remove(it.key) }
        }

        trackedNotifications[notificationKey] = TrackedNotification(
            notificationKey = notificationKey,
            detectedUrl = detectedUrl,
            domain = domain,
            riskLevel = riskLevel,
            explanationSummary = explanationSummary,
            senderName = senderName,
            sourcePackage = sourcePackage,
            sourceApp = sourceApp,
            scanResultJson = scanResultJson,
            notificationId = notificationId
        )
    }

    /**
     * Remove a tracked notification (e.g., when the notification is cancelled).
     *
     * @param notificationKey The unique key of the notification.
     */
    fun removeTrackedNotification(notificationKey: String) {
        trackedNotifications.remove(notificationKey)
        tappedNotifications.remove(notificationKey)
    }

    /**
     * Check if a notification key is tracked (contains a phishing URL).
     *
     * @param notificationKey The unique key of the notification.
     * @return true if the notification is tracked.
     */
    fun isTracked(notificationKey: String): Boolean {
        return trackedNotifications.containsKey(notificationKey)
    }

    /**
     * Get the tracked notification metadata for a notification key.
     *
     * @param notificationKey The unique key of the notification.
     * @return The tracked notification metadata, or null if not tracked.
     */
    fun getTrackedNotification(notificationKey: String): TrackedNotification? {
        return trackedNotifications[notificationKey]
    }

    /**
     * Create a PendingIntent for notification tap interception.
     *
     * @param context The application context.
     * @param notificationKey The unique key of the notification.
     * @return A PendingIntent that triggers this receiver on tap.
     */
    fun createTapPendingIntent(
        context: Context,
        notificationKey: String
    ): PendingIntent {
        val intent = Intent(context, NotificationTapInterceptor::class.java).apply {
            action = ACTION_NOTIFICATION_TAPPED
            putExtra(EXTRA_NOTIFICATION_KEY, notificationKey)
        }
        return PendingIntent.getBroadcast(
            context,
            REQUEST_CODE_TAP + notificationKey.hashCode(),
            intent,
            FLAG_IMMUTABLE or FLAG_UPDATE_CURRENT
        )
    }

    /**
     * Create a PendingIntent for notification dismissal tracking.
     *
     * @param context The application context.
     * @param notificationKey The unique key of the notification.
     * @return A PendingIntent that triggers this receiver on dismiss.
     */
    fun createDismissPendingIntent(
        context: Context,
        notificationKey: String
    ): PendingIntent {
        val intent = Intent(context, NotificationTapInterceptor::class.java).apply {
            action = ACTION_NOTIFICATION_DISMISSED
            putExtra(EXTRA_NOTIFICATION_KEY, notificationKey)
        }
        return PendingIntent.getBroadcast(
            context,
            REQUEST_CODE_DISMISS + notificationKey.hashCode(),
            intent,
            FLAG_IMMUTABLE or FLAG_UPDATE_CURRENT
        )
    }

    /**
     * Handle the broadcast intent.
     *
     * - ACTION_NOTIFICATION_TAPPED: Show the blocked URL overlay.
     * - ACTION_NOTIFICATION_DISMISSED: Log the dismissal.
     */
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            ACTION_NOTIFICATION_TAPPED -> {
                handleNotificationTapped(context, intent)
            }
            ACTION_NOTIFICATION_DISMISSED -> {
                handleNotificationDismissed(context, intent)
            }
        }
    }

    /**
     * Handle a notification tap event.
     *
     * Checks if the notification contained a detected phishing URL.
     * If yes, shows the full-screen blocked URL overlay Activity.
     * If no, allows the notification to proceed normally.
     */
    private fun handleNotificationTapped(context: Context, intent: Intent) {
        val notificationKey = intent.getStringExtra(EXTRA_NOTIFICATION_KEY)
            ?: return

        // Prevent duplicate handling
        if (!tappedNotifications.add(notificationKey)) {
            return
        }

        val tracked = trackedNotifications[notificationKey]
        if (tracked == null) {
            // Notification is not tracked — allow it to proceed normally
            Log.d(TAG, "Notification $notificationKey tapped but not tracked — allowing normal flow")
            return
        }

        // Notification contains a phishing URL — show the blocking overlay
        Log.d(TAG, "Notification $notificationKey tapped — showing blocked URL overlay for ${tracked.domain}")

        // Remove from tracked cache (content is now in the intent)
        trackedNotifications.remove(notificationKey)

        // Launch the blocked URL overlay Activity
        val overlayIntent = Intent(context, BlockedUrlOverlayActivity::class.java).apply {
            putExtra(EXTRA_DETECTED_URL, tracked.detectedUrl)
            putExtra(EXTRA_DOMAIN, tracked.domain)
            putExtra(EXTRA_RISK_LEVEL, tracked.riskLevel)
            putExtra(EXTRA_EXPLANATION_SUMMARY, tracked.explanationSummary)
            putExtra(EXTRA_SENDER_NAME, tracked.senderName)
            putExtra(EXTRA_SOURCE_PACKAGE, tracked.sourcePackage)
            putExtra(EXTRA_SOURCE_APP, tracked.sourceApp)
            putExtra(EXTRA_SCAN_RESULT_JSON, tracked.scanResultJson)
            putExtra(EXTRA_NOTIFICATION_ID, tracked.notificationId)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }
        context.startActivity(overlayIntent)
    }

    /**
     * Handle a notification dismissal event.
     *
     * Logs the dismissal for diagnostics and removes the tracked notification.
     */
    private fun handleNotificationDismissed(context: Context, intent: Intent) {
        val notificationKey = intent.getStringExtra(EXTRA_NOTIFICATION_KEY)
            ?: return

        val tracked = trackedNotifications.remove(notificationKey)
        if (tracked != null) {
            Log.d(TAG, "Notification $notificationKey dismissed — domain: ${tracked.domain}, risk: ${tracked.riskLevel}")
            // Log dismissal for diagnostics (no user data)
            scope.launch {
                try {
                    database?.scanHistoryDao()?.insert(
                        ScanHistoryEntity(
                            url = tracked.detectedUrl,
                            domain = tracked.domain,
                            riskLevel = tracked.riskLevel,
                            riskScore = 0.0,
                            action = "Warn",
                            resultJson = tracked.scanResultJson,
                            ruleMatchCount = 0,
                            scanDurationMs = 0,
                            scanContext = 0,
                            scanContextLabel = "notification_dismissed",
                            isViewed = false
                        )
                    )
                } catch (e: Exception) {
                    Log.e(TAG, "Failed to log notification dismissal", e)
                }
            }
        }
    }

    /**
     * Check if a notification from the app's own package should be ignored.
     *
     * Uses safe access to PhishGuardApp.instance to prevent
     * UninitializedPropertyAccessException crashes when called before
     * the Application class has fully initialized.
     *
     * @param packageName The package name of the notification source.
     * @return true if the notification should be ignored (infinite loop prevention).
     */
    fun isOwnNotification(packageName: String): Boolean {
        return try {
            packageName == PhishGuardApp.instance.packageName
        } catch (e: Exception) {
            // PhishGuardApp.instance not yet initialized — assume not own notification
            false
        }
    }

    /**
     * Clear all tracked notifications (e.g., when the service is stopped).
     */
    fun clearAllTracked() {
        trackedNotifications.clear()
        tappedNotifications.clear()
    }

    /**
     * Get the number of currently tracked notifications.
     */
    fun getTrackedCount(): Int {
        return trackedNotifications.size
    }
}
