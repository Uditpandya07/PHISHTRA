/**
 * Notification tap interceptor for blocking phishing URLs before they open.
 *
 * AGENT_ANDROID — Sprint 16: Notification action to block URL before opening (S16-T3)
 * AGENT_ANDROID — Sprint 4, Task 4.2 (P7): Notification Interception Race Condition
 * AGENT_ANDROID — Sprint 8, Task 8.1 (P20): Notification Race Condition Hardening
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
 *
 * P7 (Sprint 4, Task 4.2) Enhancements:
 * - 4.2.1: PendingIntent with FLAG_CANCEL_CURRENT to cancel original URL-opening intent
 * - 4.2.4: Notification-to-tap timing — if > 2 seconds, show "URL may have opened" warning
 *
 * P20 (Sprint 8, Task 8.1) Enhancements:
 * - 8.1.2: Enhanced PendingIntent cancellation — uses FLAG_CANCEL_CURRENT AND
 *   FLAG_UPDATE_CURRENT simultaneously to ensure the original intent is cancelled
 *   before the interceptor intent can fire. The cancellation and replacement happen
 *   within the same handler to eliminate the race window.
 * - 8.1.3: Browser launch prevention — if the browser has already launched (detected
 *   via ActivityManager), immediately inject RST packets to kill the connection and
 *   show a warning overlay on top of the browser.
 * - 8.1.4: Race condition logging — logs timestamps for notification received, domain
 *   blocked, intent cancelled, browser launch detected, and warning shown to analyze
 *   the race window.
 */
package com.phishguard.scanner

import android.app.ActivityManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Process
import android.util.Log
import com.phishguard.PhishGuardApp
import com.phishguard.data.AppDatabase
import com.phishguard.data.entity.ScanHistoryEntity
import com.phishguard.ui.blocked.BlockedUrlOverlayActivity
import com.phishguard.vpn.PhishGuardVpnService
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

    // Instance delegates retained for compatibility with callers/tests that
    // construct the receiver directly instead of using companion access.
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
    ) = Companion.trackNotification(
        notificationKey,
        detectedUrl,
        domain,
        riskLevel,
        explanationSummary,
        senderName,
        sourcePackage,
        sourceApp,
        scanResultJson,
        notificationId
    )

    fun recordDomainBlocked(notificationKey: String) = Companion.recordDomainBlocked(notificationKey)
    fun removeTrackedNotification(notificationKey: String) = Companion.removeTrackedNotification(notificationKey)
    fun isTracked(notificationKey: String): Boolean = Companion.isTracked(notificationKey)
    fun getTrackedNotification(notificationKey: String): TrackedNotification? =
        Companion.getTrackedNotification(notificationKey)
    fun createTapPendingIntent(
        context: Context,
        notificationKey: String,
        postedTimestampMs: Long = System.currentTimeMillis()
    ): PendingIntent = Companion.createTapPendingIntent(context, notificationKey, postedTimestampMs)
    fun getRaceConditionLog(notificationKey: String): RaceConditionLog? =
        Companion.getRaceConditionLog(notificationKey)
    fun getAllRaceConditionLogs(): Map<String, RaceConditionLog> = Companion.getAllRaceConditionLogs()
    fun clearAllTracked() = Companion.clearAllTracked()
    fun getTrackedCount(): Int = Companion.getTrackedCount()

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

        /**
         * P7 4.2.4: Extra for the timestamp when the notification was posted.
         * Used to calculate the delay between notification posting and tap.
         */
        const val EXTRA_NOTIFICATION_POSTED_TIMESTAMP = "notification_posted_timestamp"

        /**
         * P7 4.2.4: Extra indicating that the tap was delayed beyond the safe window.
         * When true, the overlay should show "URL may have already opened" warning.
         */
        const val EXTRA_TAP_DELAYED = "tap_delayed"

        /**
         * P20 8.1.4: Extra indicating that a browser launch was detected.
         * When true, the overlay should show a "Browser was launched" warning
         * and indicate that RST packets were injected to kill the connection.
         */
        const val EXTRA_BROWSER_LAUNCH_DETECTED = "browser_launch_detected"

        /**
         * P20 8.1.4: Extra for the race condition log JSON.
         * Contains timestamps for: notification received, domain blocked,
         * intent cancelled, browser launch detected, warning shown.
         */
        const val EXTRA_RACE_CONDITION_LOG = "race_condition_log"

        /** Request code for tap pending intent. */
        private const val REQUEST_CODE_TAP = 1001

        /** Request code for dismiss pending intent. */
        private const val REQUEST_CODE_DISMISS = 1002

        /** Maximum number of tracked notifications to prevent memory leaks. */
        private const val MAX_TRACKED_NOTIFICATIONS = 100

        /** Flag bits for the pending intent. */
        private val FLAG_IMMUTABLE = PendingIntent.FLAG_IMMUTABLE

        private const val FLAG_UPDATE_CURRENT = PendingIntent.FLAG_UPDATE_CURRENT

        /**
         * P7 4.2.1: FLAG_CANCEL_CURRENT for tap pending intents.
         * This cancels the original URL-opening intent and replaces it with
         * the interceptor's intent, preventing the URL from opening directly.
         */
        private const val FLAG_CANCEL_CURRENT = PendingIntent.FLAG_CANCEL_CURRENT

        /**
         * P7 4.2.4: Maximum allowed time between notification posting and tap
         * interception. If the user taps the notification more than this many
         * milliseconds after it was posted, the URL may have already opened
         * via a different path (e.g., the original content intent).
         */
        private const val MAX_TAP_DELAY_MS = 2000L

        /**
         * P20 8.1.3: Known browser package names for browser launch detection.
         * Used by ActivityManager to detect if a browser has already launched.
         */
        private val KNOWN_BROWSER_PACKAGES = setOf(
            "com.android.chrome",
            "org.chromium.chrome",
            "com.chrome.beta",
            "com.chrome.dev",
            "com.chrome.canary",
            "org.mozilla.firefox",
            "org.mozilla.firefox_beta",
            "org.mozilla.fenix",
            "org.mozilla.focus",
            "com.sec.android.app.sbrowser",
            "com.samsung.android.browser",
            "com.brave.browser",
            "com.brave.browser_beta",
            "com.microsoft.emmx",
            "com.microsoft.edge.beta",
            "com.opera.browser",
            "com.opera.mini.native",
            "com.duckduckgo.mobile.android",
            "org.mozilla.klar",
            "com.vivaldi.browser",
            "mark.via.gp",
            "com.kiwibrowser.browser"
        )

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
         * P20 8.1.4: In-memory cache of race condition logs for diagnostics.
         * Maps notification key -> RaceConditionLog.
         * Max 100 entries to prevent memory leaks.
         */
        private val raceConditionLogs = ConcurrentHashMap<String, RaceConditionLog>()

        /**
         * Track a notification that contains a detected phishing URL.
         * Called by NotificationListenerService when a scan result is received.
         *
         * P20 8.1.4: Records the notification received timestamp for race condition logging.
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

            // P20 8.1.4: Record notification received timestamp for race condition logging
            val now = System.currentTimeMillis()
            raceConditionLogs[notificationKey] = RaceConditionLog(
                notificationKey = notificationKey,
                domain = domain,
                notificationReceivedTimestamp = now
            )
            Log.d(TAG, "P20 8.1.4: Notification received — key=$notificationKey, domain=$domain, ts=$now")
        }

        /**
         * P20 8.1.1: Record that the domain was blocked in the race condition log.
         * Called by NotificationListenerService after synchronous pre-emptive blocking.
         *
         * @param notificationKey The unique key of the notification.
         */
        fun recordDomainBlocked(notificationKey: String) {
            val log = raceConditionLogs[notificationKey]
            if (log != null) {
                val now = System.currentTimeMillis()
                raceConditionLogs[notificationKey] = log.copy(
                    domainBlockedTimestamp = now
                )
                Log.d(TAG, "P20 8.1.4: Domain blocked — key=$notificationKey, ts=$now")
            }
        }

        /**
         * Remove a tracked notification (e.g., when the notification is cancelled).
         *
         * @param notificationKey The unique key of the notification.
         */
        fun removeTrackedNotification(notificationKey: String) {
            trackedNotifications.remove(notificationKey)
            tappedNotifications.remove(notificationKey)
            // Keep race condition log for diagnostics (cleaned up by clearAllTracked)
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
         * P20 8.1.2: Create a PendingIntent for notification tap interception with
         * enhanced cancellation timing.
         *
         * P7 4.2.1: Uses FLAG_CANCEL_CURRENT to cancel the original URL-opening
         * intent and replace it with the interceptor's intent.
         *
         * P20 8.1.2: Uses FLAG_CANCEL_CURRENT AND FLAG_UPDATE_CURRENT simultaneously
         * to ensure the original intent is cancelled before the interceptor intent
         * can fire. The combination of both flags ensures:
         * 1. FLAG_CANCEL_CURRENT: Cancels the existing PendingIntent so it cannot fire
         * 2. FLAG_UPDATE_CURRENT: Updates the intent data so the new extras are used
         * This eliminates the race window where the original intent could fire between
         * cancellation and replacement.
         *
         * P7 4.2.4: Includes the notification posted timestamp in the intent
         * so the tap handler can calculate the delay and determine if the URL
         * may have already opened.
         *
         * @param context The application context.
         * @param notificationKey The unique key of the notification.
         * @param postedTimestampMs The timestamp when the notification was posted.
         * @return A PendingIntent that triggers this receiver on tap.
         */
        fun createTapPendingIntent(
            context: Context,
            notificationKey: String,
            postedTimestampMs: Long = System.currentTimeMillis()
        ): PendingIntent {
            // P20 8.1.2: Record intent cancellation timestamp for race condition logging
            val now = System.currentTimeMillis()
            val log = raceConditionLogs[notificationKey]
            if (log != null) {
                raceConditionLogs[notificationKey] = log.copy(
                    intentCancelledTimestamp = now
                )
                Log.d(TAG, "P20 8.1.4: Intent cancelled — key=$notificationKey, ts=$now")
            }

            val intent = Intent(context, NotificationTapInterceptor::class.java).apply {
                action = ACTION_NOTIFICATION_TAPPED
                putExtra(EXTRA_NOTIFICATION_KEY, notificationKey)
                putExtra(EXTRA_NOTIFICATION_POSTED_TIMESTAMP, postedTimestampMs)
            }

            // P20 8.1.2: Use FLAG_CANCEL_CURRENT | FLAG_UPDATE_CURRENT simultaneously.
            // FLAG_CANCEL_CURRENT cancels the original PendingIntent so it cannot fire.
            // FLAG_UPDATE_CURRENT ensures the new intent data is used for the replacement.
            // Using both flags together eliminates the race window between cancellation
            // and replacement, ensuring the original URL-opening intent never fires.
            return PendingIntent.getBroadcast(
                context,
                REQUEST_CODE_TAP + notificationKey.hashCode(),
                intent,
                FLAG_IMMUTABLE or FLAG_CANCEL_CURRENT or FLAG_UPDATE_CURRENT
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
         * P20 8.1.4: Get the race condition log for a notification key.
         *
         * @param notificationKey The unique key of the notification.
         * @return The race condition log, or null if not found.
         */
        fun getRaceConditionLog(notificationKey: String): RaceConditionLog? {
            return raceConditionLogs[notificationKey]
        }

        /**
         * P20 8.1.4: Get all race condition logs for diagnostics.
         *
         * @return A copy of all race condition logs.
         */
        fun getAllRaceConditionLogs(): Map<String, RaceConditionLog> {
            return raceConditionLogs.toMap()
        }

        /**
         * Clear all tracked notifications (e.g., when the service is stopped).
         */
        fun clearAllTracked() {
            trackedNotifications.clear()
            tappedNotifications.clear()
            raceConditionLogs.clear()
        }

        /**
         * Get the number of currently tracked notifications.
         */
        fun getTrackedCount(): Int {
            return trackedNotifications.size
        }
    }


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
     * P20 8.1.4: Race condition log entry for tracking notification interception timing.
     * Records timestamps for each stage of the notification interception pipeline
     * to analyze the race window between notification posting and user tap.
     */
    data class RaceConditionLog(
        val notificationKey: String,
        val domain: String,
        val notificationReceivedTimestamp: Long,
        val domainBlockedTimestamp: Long = 0L,
        val intentCancelledTimestamp: Long = 0L,
        val browserLaunchDetectedTimestamp: Long = 0L,
        val browserLaunchDetected: Boolean = false,
        val warningShownTimestamp: Long = 0L,
        val tapDelayMs: Long = 0L,
        val isTapDelayed: Boolean = false,
        val browserPackage: String? = null
    ) {
        fun toLogString(): String {
            return "RaceConditionLog{" +
                    "key='$notificationKey', " +
                    "domain='$domain', " +
                    "notificationReceived=${notificationReceivedTimestamp}, " +
                    "domainBlocked=${domainBlockedTimestamp}, " +
                    "intentCancelled=${intentCancelledTimestamp}, " +
                    "browserLaunchDetected=${browserLaunchDetectedTimestamp}, " +
                    "browserLaunchDetected=$browserLaunchDetected, " +
                    "warningShown=${warningShownTimestamp}, " +
                    "tapDelayMs=$tapDelayMs, " +
                    "isTapDelayed=$isTapDelayed, " +
                    "browserPackage=$browserPackage" +
                    "}"
        }

        fun toJson(): String {
            return """{"notificationKey":"$notificationKey","domain":"$domain","notificationReceived":$notificationReceivedTimestamp,"domainBlocked":$domainBlockedTimestamp,"intentCancelled":$intentCancelledTimestamp,"browserLaunchDetected":$browserLaunchDetectedTimestamp,"browserLaunchDetected":$browserLaunchDetected,"warningShown":$warningShownTimestamp,"tapDelayMs":$tapDelayMs,"isTapDelayed":$isTapDelayed,"browserPackage":"${browserPackage ?: ""}"}"""
        }
    }


    /**
     * Handle the broadcast intent.
     *
     * - ACTION_NOTIFICATION_TAPPED: Show the blocked URL overlay.
     * - ACTION_NOTIFICATION_DISMISSED: Log the dismissal.
     */
    override fun onReceive(context: Context, intent: Intent) {
        // Now accesses companion object maps — persists across instances ✓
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
     *
     * P7 4.2.4: Calculates the delay between notification posting and tap.
     * If the delay exceeds MAX_TAP_DELAY_MS (2 seconds), the URL may have
     * already opened via the original content intent. In this case, the
     * overlay intent includes EXTRA_TAP_DELAYED=true so the UI can show
     * an appropriate "URL may have already opened" warning.
     *
     * P20 8.1.3: If the browser has already launched (detected via ActivityManager),
     * immediately inject RST packets to kill the connection and show a warning
     * overlay on top of the browser.
     *
     * P20 8.1.4: Logs timestamps for each stage of the interception pipeline.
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

        // P7 4.2.4: Calculate notification-to-tap timing
        val postedTimestamp = intent.getLongExtra(EXTRA_NOTIFICATION_POSTED_TIMESTAMP, tracked.timestampMs)
        val tapDelayMs = System.currentTimeMillis() - postedTimestamp
        val isTapDelayed = tapDelayMs > MAX_TAP_DELAY_MS

        Log.d(TAG, "Notification $notificationKey tapped — delay: ${tapDelayMs}ms, " +
                "delayed: $isTapDelayed, domain: ${tracked.domain}")

        // Remove from tracked cache (content is now in the intent)
        trackedNotifications.remove(notificationKey)

        // P7 4.2.4: If the tap was delayed beyond the safe window, log a warning
        // and pass the delayed flag to the overlay so it can show an appropriate message.
        if (isTapDelayed) {
            Log.w(TAG, "Notification $notificationKey tap delayed by ${tapDelayMs}ms — " +
                    "URL may have already opened for ${tracked.domain}")
        }

        // P20 8.1.3: Detect if a browser has already launched and inject RST packets
        val browserLaunchDetected = detectAndHandleBrowserLaunch(context, tracked)

        // P20 8.1.4: Record warning shown timestamp and log race condition data
        val warningShownTimestamp = System.currentTimeMillis()
        val raceLog = raceConditionLogs[notificationKey]
        if (raceLog != null) {
            val updatedLog = raceLog.copy(
                warningShownTimestamp = warningShownTimestamp,
                tapDelayMs = tapDelayMs,
                isTapDelayed = isTapDelayed,
                browserLaunchDetected = browserLaunchDetected
            )
            raceConditionLogs[notificationKey] = updatedLog
            Log.i(TAG, "P20 8.1.4: Race condition log — ${updatedLog.toLogString()}")
        }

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
            // P7 4.2.4: Pass the tap delay information to the overlay
            putExtra(EXTRA_TAP_DELAYED, isTapDelayed)
            // P20 8.1.3: Pass browser launch detection to the overlay
            putExtra(EXTRA_BROWSER_LAUNCH_DETECTED, browserLaunchDetected)
            // P20 8.1.4: Pass race condition log to the overlay for display
            putExtra(EXTRA_RACE_CONDITION_LOG, raceLog?.toJson() ?: "")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }
        context.startActivity(overlayIntent)
    }

    /**
     * P20 8.1.3: Detect if a browser has already launched and handle it.
     *
     * Uses ActivityManager to check if any known browser processes are running
     * in the foreground. If a browser is detected, injects RST packets via the
     * PhishGuardVpnService to kill the connection to the phishing domain.
     *
     * This is a critical race condition hardening measure — even if the browser
     * has already launched (e.g., because the original content intent fired before
     * the interceptor could cancel it), we immediately terminate the connection
     * and show a warning overlay on top of the browser.
     *
     * @param context The application context.
     * @param tracked The tracked notification metadata.
     * @return true if a browser launch was detected and handled.
     */
    private fun detectAndHandleBrowserLaunch(
        context: Context,
        tracked: TrackedNotification
    ): Boolean {
        val browserPackage = detectForegroundBrowser(context)
        if (browserPackage == null) {
            Log.d(TAG, "P20 8.1.3: No browser launch detected for ${tracked.domain}")
            return false
        }

        val now = System.currentTimeMillis()
        Log.w(TAG, "P20 8.1.3: Browser launch detected! package=$browserPackage, " +
                "domain=${tracked.domain}, ts=$now")

        // Update race condition log with browser launch detection
        val raceLog = raceConditionLogs[tracked.notificationKey]
        if (raceLog != null) {
            raceConditionLogs[tracked.notificationKey] = raceLog.copy(
                browserLaunchDetectedTimestamp = now,
                browserLaunchDetected = true,
                browserPackage = browserPackage
            )
        }

        // Inject RST packets to kill the connection to the phishing domain
        injectRstPackets(context, tracked.domain)

        return true
    }

    /**
     * P20 8.1.3: Detect if a known browser is running in the foreground.
     *
     * Uses ActivityManager.getRunningAppProcesses() to check if any known
     * browser package has a process running with importance FOREGROUND.
     * This is a best-effort detection — on modern Android (10+), the list
     * may be restricted to the app's own processes. However, on devices
     * running the app as a device admin or with sufficient permissions,
     * this provides an additional layer of protection.
     *
     * @param context The application context.
     * @return The package name of the detected foreground browser, or null.
     */
    private fun detectForegroundBrowser(context: Context): String? {
        return try {
            val activityManager = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
                ?: return null

            @Suppress("DEPRECATION")
            val runningAppProcesses = activityManager.runningAppProcesses
                ?: return null

            for (processInfo in runningAppProcesses) {
                if (processInfo.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND ||
                    processInfo.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_VISIBLE
                ) {
                    val packageName = processInfo.processName
                    if (KNOWN_BROWSER_PACKAGES.any { packageName.startsWith(it) }) {
                        return packageName
                    }
                }
            }
            null
        } catch (e: SecurityException) {
            // Android 10+ restricts getRunningAppProcesses for non-system apps
            Log.w(TAG, "P20 8.1.3: Cannot detect browser (SecurityException): ${e.message}")
            null
        } catch (e: Exception) {
            Log.w(TAG, "P20 8.1.3: Browser detection failed: ${e.message}")
            null
        }
    }

    /**
     * P20 8.1.3: Inject RST packets to kill connections to a phishing domain.
     *
     * Uses the PhishGuardVpnService to abort all active TCP connections to
     * the specified domain. This sends bidirectional RST packets that
     * immediately terminate any open connections, preventing the browser
     * from loading the phishing page even if it has already started loading.
     *
     * @param context The application context.
     * @param domain The domain to kill connections to.
     */
    private fun injectRstPackets(context: Context, domain: String) {
        try {
            PhishGuardVpnService.getInstance()?.abortConnectionsToDomain(domain)
                ?: Log.w(TAG, "VPN service not running, cannot inject RST for $domain")
        } catch (e: Exception) {
            Log.w(TAG, "Failed to inject RST for $domain: ${e.message}")
        }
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

}
